/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Protokół wymiany Claude.ai (silnik danaco-core-crs)
   ─────────────────────────────────────────────────────────────
   ZASADA: HUB nie powiela logiki silnika. Wysyła do Claude.ai
   instrukcje wywołania konkretnego AGENTA / MODUŁU silnika
   z pełnym kontekstem sprawy. Claude (z zainstalowanym skillem
   danaco-core-crs) wywołuje silnik i odpowiada strukturyzowanym
   markdownem który HUB parsuje do vault.cases[i].X.

   17 presetów (15 silnika + proc + render) odpowiadających pipeline'owi:

   AGENCI WARSTWY EKSPERCKIEJ (10):
   - agent-0-orchestrator    — synteza strategiczna, selekcja armaty
   - agent-1-mapa           — Mapa sprawy (szablon 01)
   - agent-1-karta          — Karta kontrolna teczki (szablon 02)
   - agent-2-dekonstrukcja  — Raport dekonstrukcyjny (szablon 03, ≥18 znalezisk)
   - agent-3-lex            — Dokument operacyjny LEX (szablon 04, progi/rygor)
   - agent-4-subsumpcja-klasyczna — PVP A/B/C (szablon 05)
   - agent-5-subsumpcja-kreatywna — Argumentacja nieoczywista (szablon 06, ≥12 prop.)
   - agent-6-contra         — Macierz kontrargumentów (szablon 07)
   - agent-7-brief          — Brief pisma 11 elementów (szablon 08) ★ PUNKT KONTROLNY
   - agent-8-redaktor       — Pełne pismo (szablon 09)
   - agent-9-audyt          — Audyt Gate 0-6 (szablon 10)

   MODUŁY DODATKOWE (7):
   - danaco-strategia       — plan długoterminowy + timeline
   - danaco-mowa           — plan przesłuchań + mowa końcowa
   - danaco-egzekucja      — wnioski egzekucyjne + skarga 767 KPC
   - danaco-koszty         — kalkulator UKSC/PPSA/taksy/biegli
   - danaco-zarzuty        — generator zarzutów apelacyjnych
   - danaco-proc           — walidator procedury (Gate 0/1: właściwość, dopuszczalność, terminy, opłaty)
   - danaco-render         — render pisma w 3 audytoria (sąd / klient / pełne)
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const API = window.__DANACO_API_BASE__ || location.origin;
  const LIVE = window.__DANACO_API_MODE__;

  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
  function toast(msg, kind){ if(typeof window.toast==='function'){ window.toast(msg, kind||'ok'); return; } console.debug('[protokol]', msg); }
  function todayISO(){ return new Date().toISOString().slice(0,10); }
  function nowISO(){ return new Date().toISOString(); }

  function getCurrentCase(){
    if(typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) return CURRENT_CASE;
    return null;
  }
  function getCurrentVaultCase(){
    const c = getCurrentCase();
    if(!c || !window.__VAULT_BY_FOLDER) return null;
    return window.__VAULT_BY_FOLDER[c.folder] || null;
  }
  async function reloadVault(){
    if(!LIVE) return;
    try {
      const r = await fetch('/vault.json?v='+Date.now(), {cache:'no-store'});
      if(!r.ok) return;
      const vault = await r.json();
      const V={}; (vault.cases||[]).forEach(vc=>{ V[vc.folder]=vc; });
      window.__VAULT_BY_FOLDER = V;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:62'); }
  }
  async function apiAppend(caseId, field, entry){
    if(!LIVE) return false;
    const r = await fetch(API+'/api/case/'+encodeURIComponent(caseId)+'/append/'+field, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(entry)
    });
    if(!r.ok) return false;
    return await r.json();
  }
  async function apiMerge(caseId, patch){
    if(!LIVE) return false;
    const r = await fetch(API+'/api/case/'+encodeURIComponent(caseId)+'/merge', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(patch)
    });
    if(!r.ok) return false;
    return await r.json();
  }

  // ═════════════════════════════════════════════════════════════
  //  RYGORY i ich progi (z SKILL.md sekcja 6)
  // ═════════════════════════════════════════════════════════════
  const PROGI_LEX = {
    'liberalny':  { pokaz_artykul: 3,  wzmocnij: 5,  znajdz_linie: 1, pokaz_komentarz: 0 },
    'rygor':      { pokaz_artykul: 5,  wzmocnij: 10, znajdz_linie: 3, pokaz_komentarz: 2 },
    'sciezka_sn': { pokaz_artykul: 10, wzmocnij: 20, znajdz_linie: 5, pokaz_komentarz: 4 },
  };
  const PROGI_STYL = {
    'liberalny':  { hedging_max: 3, intro_min: 2,  formula_density: 0.5, mosty_min: 2,  skala_min: 2 },
    'rygor':      { hedging_max: 1, intro_min: 5,  formula_density: 1.5, mosty_min: 5,  skala_min: 3 },
    'sciezka_sn': { hedging_max: 0, intro_min: 10, formula_density: 3.0, mosty_min: 10, skala_min: 4 },
  };

  // ═════════════════════════════════════════════════════════════
  //  PRESETY — 15 zadań dla Claude.ai z silnikiem danaco-core-crs
  // ═════════════════════════════════════════════════════════════
  const PRESETY = {
    // ── ORCHESTRATOR ──────────────────────────────────────────
    'agent-0-orchestrator': {
      grupa: 'Agenci',
      lab: 'Agent-0 Orchestrator — synteza + selekcja armaty',
      opis: 'Mózg sprawy. Po wszystkich agentach 1-6 wykonuje syntezę strategiczną i SELEKCJĘ ARMATY GŁÓWNEJ (max 2 kandydatów). Generuje raport syntezy.',
      szablon: 'szablon_10_raport_audytu.docx',
      sekcje: ['SYNTEZA_STRATEGICZNA','ARMATA_GLOWNA','ARMATA_ZAPASOWA','RYZYKA_KONCOWE','DECYZJA_OPERATORA'],
      prompt: (c, vc, extra) => engineCall('Agent-0 Orchestrator', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('Agent-1 Inventarium causae', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('Agent-1 Karta kontrolna', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('Agent-2 Advocatus dissecans', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('Agent-3 Inquisitor iuris', c, vc, extra,
        getRygorBlok(vc) + '\n\nWykonaj NAWIGACJĘ LEX dobierając wszystkie istotne dla sprawy: przepisy, orzeczenia, komentarze, linie orzecznicze. Egzekwuj progi liczbowe per rygor.\n\n## WYMAGANE SEKCJE\n- `## PRZEPISY_BAZOWE` — lista artykułów: `- art. N § M Akt | brzmienie | funkcja w sprawie`\n- `## ORZECZNICTWO` — lista tez: `- SYGNATURA | sąd | data | teza | wzmacnia: [argument]`\n- `## KOMENTARZE` — komentarze doktrynalne: `- TYTUŁ | autor | LEX/el rok | fragment`\n- `## LINIE_ORZECZNICZE` — nazwa linii + sygnatura założycielska + 2-3 podtrzymujące\n- `## LEX_TRACE` — log wywołań nawigatora: `pokaz_artykul()×N, wzmocnij()×M, znajdz_linie()×K, pokaz_komentarz()×L` z liczbami spełniającymi progi'
      ),
    },

    // ── AGENT-4: SUBSUMPCJA KLASYCZNA (szablon 05) ─────────────
    'agent-4-subsumpcja-klasyczna': {
      grupa: 'Agenci',
      lab: 'Agent-4 Subsumpcja klasyczna — PVP A/B/C',
      opis: 'Subsumpcja prima facie w 5-elementowej kotwicy (norma + próg uznania + fakt + dowód + skutek). Warianty PVP A/B/C z prawdopodobieństwami.',
      szablon: 'szablon_05_subsumpcja_klasyczna.docx',
      sekcje: ['SUBSUMPCJA_KOTWICE','WARIANT_A','WARIANT_B','WARIANT_C','KANDYDACI_ARMATY'],
      prompt: (c, vc, extra) => engineCall('Agent-4 Subsumptor evidens', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('Agent-5 Subsumptor inveniens', c, vc, extra,
        getRygorBlok(vc) + '\n\nWygeneruj ARGUMENTACJĘ NIEOCZYWISTĄ w 6 wymiarach. Min. 2 propozycje/wymiar. Łącznie ≥12 (≥20 dla sciezka_sn).\n\n## WYMAGANE SEKCJE (≥2 propozycje KAŻDA)\n- `## LEX_SPECIALIS_UKRYTA` — przepisy szczególne pominięte w oczywistej subsumpcji\n- `## KLAUZULE_GENERALNE` — zasady współżycia społecznego, dobra wiara, słuszność w kontekście\n- `## SYNTEZA_MIEDZYGALEZIOWA` — argumenty z innych gałęzi prawa (np. KC w KPK)\n- `## WYKLADNIA_KONSTYTUCYJNA` — wykładnia w świetle Konstytucji RP\n- `## WYKLADNIA_KONWENCYJNA` — w świetle EKPCz / KP UE / orzeczeń ETPCz/TSUE\n- `## ARGUMENT_Z_ZASAD` — argumenty z zasad prawa (uniwersalne)'
      ),
    },

    // ── AGENT-6: CONTRA (szablon 07) ───────────────────────────
    'agent-6-contra': {
      grupa: 'Agenci',
      lab: 'Agent-6 Contra — macierz kontrargumentów (czerwony zespół)',
      opis: 'Czerwony zespół — symulacja ataków strony przeciwnej w 6 wymiarach. Plan obrony + ocena ryzyka.',
      szablon: 'szablon_07_macierz_kontrargumentow.docx',
      sekcje: ['ATAK_NA_FAKTY','ATAK_NA_DOWODY','ATAK_NA_NORMĘ','ATAK_NA_WYKLADNIE','ATAK_PROCEDURALNY','PLAN_OBRONY'],
      prompt: (c, vc, extra) => engineCall('Agent-6 Advocatus diaboli', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('Agent-7 Redactor brevis', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('Agent-8 Redactor plenus', c, vc, extra,
        getRygorBlok(vc) + '\n\nNapisz PEŁNE PISMO PROCESOWE w szablonie A-J. Język SN. Każdy akapit kluczowy z mostem TEZA→NORMA→AUTORYTET→SKUTEK. Każda teza z pinpointem D-XX i sygnaturą orzeczenia.\n\n## ZATWIERDZONY BRIEF\n' + (extra || '(brief musi być wklejony lub w danych sprawy)') + '\n\n## WYMAGANE SEKCJE PISMA\n- `## PISMO_KOMPARYCJA` — sąd, sygnatura, strony pełne\n- `## PISMO_PETITUM` — wnoszę o / zaskarżam\n- `## PISMO_ZARZUTY` — numerowane, z podstawą + pinpointem + fragmentem wyroku (jeśli apelacja)\n- `## PISMO_UZASADNIENIE` — pełne uzasadnienie każdego zarzutu (most argumentacyjny)\n- `## PISMO_WNIOSKI_DOWODOWE` — z tezą dowodową\n- `## PISMO_KOSZTY` — kalkulacja opłaty + wniosek o zwolnienie/zwrot\n- `## PISMO_ZALACZNIKI` — numerowana lista\n- `## LEX_TRACE` — log wywołań nawigatora LEX (≥ progi per rygor)'
      ),
    },

    // ── AGENT-9: AUDYT GATE 0-6 (szablon 10) ───────────────────
    'agent-9-audyt': {
      grupa: 'Agenci',
      lab: 'DanacoGate — Audyt jakości (bramki 0–9)',
      opis: '7 bramek jakości. Bez 7/7 PASS pismo NIE jest dopuszczone do złożenia.',
      szablon: 'szablon_10_raport_audytu.docx',
      sekcje: ['GATE_0','GATE_1','GATE_2','GATE_3','GATE_4','GATE_5','GATE_6','KONKLUZJA_AUDYTU'],
      prompt: (c, vc, extra) => engineCall('Agent-9 Custos qualitatis', c, vc, extra,
        'Wykonaj AUDYT pisma w 10 bramkach 0–9 (komponent danaco-gate). Dla każdej bramki: PASS lub blokada (KRYTYCZNA/WYSOKA/ŚREDNIA) z konkretnym wskazaniem co poprawić; bramka pozbawiona danych = POMINIĘTA (nigdy nie pozoruj wyniku pozytywnego).\n\n## WYMAGANE SEKCJE\n- `## BRAMKA_0` — Zgodność reżimowa (KPC/KPK/KPA/PPSA/OP/KP, droga sądowa, forum)\n- `## BRAMKA_1` — Dopuszczalność środka i terminy (termin, legitymacja, opłata, doręczenia, granice)\n- `## BRAMKA_2` — Pokrycie dowodowe (każda teza z dowodem i pinpointem k.NN)\n- `## BRAMKA_3` — Prowenancja źródeł (każde stanowisko z bazy LEX, rejestr prowenancji, progi per rygor)\n- `## BRAMKA_4` — Zgodność z briefem + formalia (11 elementów briefu, komparycja, petitum, załączniki)\n- `## BRAMKA_5` — Zarzuty zaskarżeniowe (format trójelementowy, wpływ uchybienia, duplikaty)\n- `## BRAMKA_6` — Warstwa językowa / DanacoStyl (hedging, mosty arg., gęstość formuł, skala siły)\n- `## BRAMKA_7` — Spójność grafu sprawy (linia wiodąca vs kontrargumentacja i riposty)\n- `## BRAMKA_8` — Wierność cytatu (orzeczenia i przepisy wierne źródłu)\n- `## BRAMKA_9` — Prognoza i strategia (spójność z syntezą strategiczną i oceną szans)\n- `## KONKLUZJA_AUDYTU` — werdykt DOPUSZCZONE / DO POPRAWY / ZABLOKOWANE + punktacja + lista blokad'
      ),
    },

    // ── MODUŁ: DanacoStrategia ─────────────────────────────────
    'danaco-strategia': {
      grupa: 'Moduły',
      lab: 'DanacoStrategia — plan długoterminowy',
      opis: 'Plan długoterminowy sprawy: lista pism w cyklu, mapa decyzyjna, kosztorys (UKSC + taksy + biegli), timeline klienta.',
      sekcje: ['MAPA_DECYZYJNA','TIMELINE_KLIENTA','LISTA_PISM','KOSZTORYS','KAMIENIE_MILOWE'],
      prompt: (c, vc, extra) => engineCall('DanacoStrategia', c, vc, extra,
        'Wykonaj PLAN DŁUGOTERMINOWY sprawy. Mapa decyzyjna, timeline klienta, lista pism w cyklu, kosztorys.\n\n## WYMAGANE SEKCJE\n- `## MAPA_DECYZYJNA` — drzewo decyzji: jeśli X to Y, jeśli A to B (warianty przebiegu sprawy)\n- `## TIMELINE_KLIENTA` — chronologia oczekiwań klienta z datami\n- `## LISTA_PISM` — pisma do napisania w cyklu sprawy z priorytetami\n- `## KOSZTORYS` — UKSC + taksy adwokackie + biegli + inne\n- `## KAMIENIE_MILOWE` — kluczowe punkty decyzyjne w sprawie'
      ),
    },

    // ── MODUŁ: DanacoMowa ──────────────────────────────────────
    'danaco-mowa': {
      grupa: 'Moduły',
      lab: 'DanacoMowa — przesłuchania + mowa końcowa',
      opis: 'Plan przesłuchań (własny ↔ obcy świadek), mowa końcowa (5 sekcji), anti-cross własnego świadka.',
      sekcje: ['PLAN_PRZESLUCHANIA_WLASNY','PLAN_PRZESLUCHANIA_OBCY','ANTI_CROSS','MOWA_KONCOWA'],
      prompt: (c, vc, extra) => engineCall('DanacoMowa', c, vc, extra,
        'Wygeneruj PLAN PRZESŁUCHAŃ + MOWĘ KOŃCOWĄ.\n\n## DODATKOWE INSTRUKCJE\n' + (extra || '(określ których świadków przesłuchujesz)') + '\n\n## WYMAGANE SEKCJE\n- `## PLAN_PRZESLUCHANIA_WLASNY` — pytania własnemu świadkowi (potwierdzenie tez)\n- `## PLAN_PRZESLUCHANIA_OBCY` — pytania świadkowi przeciwnika (podważenie wiarygodności)\n- `## ANTI_CROSS` — jak przygotować własnego świadka na cross-examination\n- `## MOWA_KONCOWA` — 5 sekcji: wstęp, stan faktyczny, ocena prawna, polemika, konkluzja'
      ),
    },

    // ── MODUŁ: DanacoEgzekucja ─────────────────────────────────
    'danaco-egzekucja': {
      grupa: 'Moduły',
      lab: 'DanacoEgzekucja — etap wykonawczy',
      opis: 'Wniosek o klauzulę wykonalności, wniosek egzekucyjny (6 sposobów), skarga 767 KPC, kalkulator opłat komorniczych.',
      sekcje: ['WNIOSEK_KLAUZULA','WNIOSEK_EGZEKUCYJNY','SPOSOBY_EGZEKUCJI','SKARGA_767','KOSZTY_KOMORNICZE'],
      prompt: (c, vc, extra) => engineCall('DanacoEgzekucja', c, vc, extra,
        'Wykonaj OPRACOWANIE ETAPU WYKONAWCZEGO.\n\n## DODATKOWE INSTRUKCJE\n' + (extra || '(typ czynności egzek.)') + '\n\n## WYMAGANE SEKCJE\n- `## WNIOSEK_KLAUZULA` — projekt wniosku o klauzulę wykonalności\n- `## WNIOSEK_EGZEKUCYJNY` — projekt wniosku do komornika\n- `## SPOSOBY_EGZEKUCJI` — 6 sposobów: nieruchomości, ruchomości, wynagrodzenie, rachunek, wierzytelności, inne\n- `## SKARGA_767` — projekt skargi na czynności komornika (art. 767 KPC)\n- `## KOSZTY_KOMORNICZE` — kalkulacja opłat egzekucyjnych'
      ),
    },

    // ── MODUŁ: DanacoKoszty ────────────────────────────────────
    'danaco-koszty': {
      grupa: 'Moduły',
      lab: 'DanacoKoszty — kalkulator opłat',
      opis: 'Kalkulator: UKSC (cywilne) / PPSA (admin) / taksy adwokackie / koszty biegłych / opłaty kancelaryjne.',
      sekcje: ['OPLATA_SADOWA','TAKSA_ADWOKACKA','KOSZTY_BIEGLYCH','OPLATY_KANCELARYJNE','RAZEM_KOSZTY'],
      prompt: (c, vc, extra) => engineCall('DanacoKoszty', c, vc, extra,
        'Oblicz KOSZTY POSTĘPOWANIA dla tej sprawy.\n\n## WYMAGANE SEKCJE\n- `## OPLATA_SADOWA` — UKSC (cywilne) lub PPSA (admin) z konkretną kwotą\n- `## TAKSA_ADWOKACKA` — wg WPS i etapu\n- `## KOSZTY_BIEGLYCH` — szacunek zaliczek na biegłych\n- `## OPLATY_KANCELARYJNE` — odpisy, akta, klauzule\n- `## RAZEM_KOSZTY` — suma kosztów po stronie operatora'
      ),
    },

    // ── MODUŁ: DanacoZarzuty ───────────────────────────────────
    'danaco-zarzuty': {
      grupa: 'Moduły',
      lab: 'DanacoZarzuty — generator zarzutów apelacyjnych',
      opis: 'Dla apelacji/skargi kasacyjnej: zarzuty materialnoprawne i procesowe z fragmentem wyroku + format przepisu + wpływ na wynik.',
      sekcje: ['ZARZUTY_MATERIALNE','ZARZUTY_PROCESOWE','HIERARCHIA_ZARZUTOW','GRANICE_ZASKARZENIA'],
      prompt: (c, vc, extra) => engineCall('DanacoZarzuty', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('DanacoProc — walidator procedury', c, vc, extra,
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
      prompt: (c, vc, extra) => engineCall('DanacoRender — renderer pism', c, vc, extra,
        'Przygotuj RENDER GOTOWEGO PISMA do TRZECH AUDYTORIÓW. Pismo musi być spójne merytorycznie we wszystkich wersjach (te same fakty i powołania), różni je TYLKO forma i poziom szczegółowości.\n\n## DODATKOWE INSTRUKCJE\n' + (extra || '(wskaż które pismo renderujesz — np. apelacja Agent-8 z dnia X; pozew z dnia Y)') + '\n\n## WYMAGANE SEKCJE\n- `## WERSJA_SAD` — wersja do złożenia w sądzie: pełna komparycja, sformalizowane petitum „Wnoszę o…", numerowane zarzuty z formatem `art. N § M Akt`, podpis, załączniki, opłata. Bez komentarzy autora, bez śladów warsztatu, bez sekcji „Uwagi".\n- `## WERSJA_KLIENT` — wersja dla klienta: TA SAMA TREŚĆ przeformułowana do języka klienta (krótkie zdania, prostsze terminy, akapit „Co to oznacza dla Ciebie?" przed każdym zarzutem, brak żargonu „in dubio pro reo" bez wyjaśnienia).\n- `## UWAGI_FORMATOWANIE` — instrukcje formatowania: czcionka (Times New Roman 12 / interlinia 1,5), marginesy, numeracja stron, miejsce na podpis, dodatkowe wskazania dla DOCX → PDF (LibreOffice headless).'
      ),
    },

    // ── DOWOLNE PYTANIE ────────────────────────────────────────
    'pelny': {
      grupa: 'Inne',
      lab: 'Dowolne pytanie + pełny kontekst',
      opis: 'Pełny kontekst sprawy + twoje pytanie. Bez wymuszania konkretnego agenta.',
      sekcje: [],
      prompt: (c, vc, extra) => engineCall('(pełny kontekst, bez sztywnego agenta)', c, vc, extra,
        (extra || '(opisz konkretne pytanie/zadanie)')
      ),
    },
  };

  // ═════════════════════════════════════════════════════════════
  //  Pomocnicze
  // ═════════════════════════════════════════════════════════════
  // Czyta konfigurację CRS z settings.json (przez globalne __DANACO_SETTINGS).
  function getCRSConfig(){
    try { return (window.__DANACO_SETTINGS || {}).crs || {}; } catch(e){ return {}; }
  }
  // Rygor: vault.cases[].sprawa_dane.rygor → vault.cases[].rygor → settings.crs.domyslny_rygor → 'rygor'
  function getRygor(vc){
    const v1 = vc && vc.sprawa_dane && vc.sprawa_dane.rygor;
    if(v1 && PROGI_LEX[v1]) return v1;
    const v2 = vc && vc.rygor;
    if(v2 && PROGI_LEX[v2]) return v2;
    const crs = getCRSConfig();
    if(crs.domyslny_rygor && PROGI_LEX[crs.domyslny_rygor]) return crs.domyslny_rygor;
    return 'rygor';
  }
  // Reżim procesowy: vault.cases[].rezim → settings.crs.domyslny_rezim → 'KPC'
  function getRezim(vc){
    const v = vc && (vc.rezim || (vc.sprawa_dane && vc.sprawa_dane.rezim));
    if(v && ['KPC','KPK','KPA','PPSA','OP','KP'].includes(v)) return v;
    const crs = getCRSConfig();
    return crs.domyslny_rezim || 'KPC';
  }
  // Tryb pracy: vault.cases[].tryb_pracy → settings.crs.tryb_pracy → 'STANDARD'
  function getTrybPracy(vc){
    const v = vc && vc.tryb_pracy;
    if(v && ['STANDARD','EMERGENCY','PREVIEW','PRODUKCJA','AUDYT'].includes(v)) return v;
    const crs = getCRSConfig();
    return crs.tryb_pracy || 'STANDARD';
  }
  // Czy agent jest aktywny w konfiguracji CRS (domyślnie tak)
  function isAgentAktywny(agentKey){
    const crs = getCRSConfig();
    const a = (crs.agenci || {})[agentKey];
    if(!a) return true;
    return a.aktywny !== false;
  }
  // Custom instructions operatora dla danego agenta
  function getCustomInstrukcje(agentKey){
    const crs = getCRSConfig();
    const a = (crs.agenci || {})[agentKey];
    return (a && a.instrukcje) ? String(a.instrukcje).trim() : '';
  }
  // Expose dla zewnętrznych modułów
  window.__protokolGetRygor = getRygor;
  window.__protokolGetRezim = getRezim;
  window.__protokolGetTrybPracy = getTrybPracy;
  window.__protokolIsAgentAktywny = isAgentAktywny;

  function getRygorBlok(vc){
    const r = getRygor(vc);
    const p = PROGI_LEX[r];
    const s = PROGI_STYL[r];
    return '## RYGOR PISMA\nrygor: **' + r + '** (' + (r==='sciezka_sn'?'najwyższy — pisma SN/SA':r==='rygor'?'standard procesowy':'liberalny — wersja robocza') + ')\n' +
           'Progi LEX: pokaz_artykul ≥' + p.pokaz_artykul + ', wzmocnij ≥' + p.wzmocnij + ', znajdz_linie ≥' + p.znajdz_linie + ', pokaz_komentarz ≥' + p.pokaz_komentarz + '\n' +
           'Progi stylu: hedging max ' + s.hedging_max + ', intro ≥' + s.intro_min + ', mosty arg. ≥' + s.mosty_min;
  }

  // ═════════════════════════════════════════════════════════════
  //  AGENT_META — pełna metodologia per agent/moduł silnika
  //  danaco-core-crs 7.0 (źródło: SKILL.md, README.md)
  // ═════════════════════════════════════════════════════════════
  // Każdy wpis dostaje: łacińską nazwę, misję, metodologię (5 kroków),
  // wymagane wywołania modułów silnika, progi liczbowe i samokontrolę.
  const AGENT_META = {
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

  function engineCall(agent, c, vc, extra, body, presetKey){
    // Jeśli presetKey nie przekazano explicitly — odczytaj z globalnej (ustawia openProtokolExport)
    presetKey = presetKey || window.__ACTIVE_PRESET_KEY || null;
    const meta = (presetKey && AGENT_META[presetKey]) || null;
    const r = getRygor(vc);
    const p = PROGI_LEX[r];
    const s = PROGI_STYL[r];
    const presetSekcje = (presetKey && PRESETY[presetKey] && PRESETY[presetKey].sekcje) || [];
    const szablon = (presetKey && PRESETY[presetKey] && PRESETY[presetKey].szablon) || null;

    let out = '';
    // ── 1. HEADER ─────────────────────────────────────────────
    out += '# AKTYWUJ system Danaco Core CRS\n';
    out += '## ŚRODOWISKO\n';
    out += '- Plugin: **danaco-core-crs** (orkiestrator + rejestr stanu sprawy `.danaco-index`/`.danaco-log` + 10 etapów analizy / 32 komponenty eksperckie; audyt w bramkach 0–9)\n';
    out += '- REGUŁA ORKIESTRATORA (wiążąca): każdą pracę otwiera **DanacoOrchestrator** — rozpoznaje zadanie i deleguje je wg właściwości do odpowiedniego komponentu (orchestrator_deleguj / orchestrator_petla / orchestrator_etap); po wykonaniu odbiera ocenę jakości wyniku. Żaden komponent nie pracuje poza delegacją orkiestratora.\n';
    out += '- Baza Danaco LEX: ustawy, tezy orzecznictwa SN/SA, linie orzecznicze, komentarze doktrynalne — podstawy wyłącznie z bazy, rejestr prowenancji cytatów\n';
    out += '- Mapa forum: 11 SA + 46 SO + 16 WSA + NSA + SN\n';
    const _tryb = getTrybPracy(vc);
    const _trybOpis = {
      'STANDARD':  '(pełny tok /danaco-dissect — wszystkie etapy + audyt 0–9)',
      'EMERGENCY': '(fast-path dla terminów <48h — etapy krytyczne, audyt skrócony)',
      'PREVIEW':   '(wersja robocza bez audytu — do iteracji)',
      'PRODUKCJA': '(wszystkie bramki wymagane DOPUSZCZONE)',
      'AUDYT':     '(tylko /danaco-gate na istniejącym piśmie)',
    }[_tryb] || '';
    out += '- Tryb pracy: **' + _tryb + '** ' + _trybOpis + '\n\n';

    // ── 2. AGENT/MODUŁ ─────────────────────────────────────────
    out += '## AGENT / MODUŁ\n';
    out += '**' + agent + '**' + (meta && meta.lac && meta.lac!=='—' ? ' *(' + meta.lac + ')*' : '') + '\n';
    if(szablon) out += 'Szablon DOCX artefaktu: `' + szablon + '`\n';
    out += '\n';

    // ── 3. REŻIM PRACY ─────────────────────────────────────────
    out += '## REŻIM PRACY\n';
    out += 'Rygor pisma: **' + r + '**' + (r==='sciezka_sn'?' — najwyższy (kasacja SN, skarga TK, sprawy precedensowe)':r==='rygor'?' — standard procesowy (pisma do SO/SA, apelacje)':' — liberalny (wersja robocza, brief operatora)') + '\n\n';
    out += '**Progi LEX wymuszane (waliduj_pokrycie_lex, Gate 3):**\n';
    out += '- `pokaz_artykul()` ≥ ' + p.pokaz_artykul + ' wywołań\n';
    out += '- `wzmocnij()` ≥ ' + p.wzmocnij + ' wywołań\n';
    out += '- `znajdz_linie_orzecznicze()` ≥ ' + p.znajdz_linie + ' wywołań\n';
    out += '- `pokaz_komentarz()` ≥ ' + p.pokaz_komentarz + ' wywołań\n\n';
    out += '**Progi DanacoStyl wymuszane (linguistic_linter, Gate 6):**\n';
    out += '- Maksimum zwrotów zakazanych (`wydaje się`, `być może`, `prawdopodobnie`): ' + s.hedging_max + '\n';
    out += '- Minimum *introductores fortes* (formuły procesowe wzmacniające): ' + s.intro_min + '\n';
    out += '- Minimum mostów argumentacyjnych TEZA→NORMA→AUTORYTET→SKUTEK: ' + s.mosty_min + '\n';
    out += '- Minimum średnia skala siły zarzutu (1–5): ' + s.skala_min + '\n\n';

    // ── 4. KONTEKST SPRAWY ─────────────────────────────────────
    out += buildBaseContext(c, vc) + '\n';

    // ── 5. MISJA AGENTA ────────────────────────────────────────
    if(meta && meta.misja){
      out += '\n## MISJA AGENTA\n' + meta.misja + '\n';
    }

    // ── 6. METODOLOGIA MYŚLENIA ────────────────────────────────
    if(meta && Array.isArray(meta.metodologia) && meta.metodologia.length){
      out += '\n## METODOLOGIA MYŚLENIA (kolejność operacji)\n';
      meta.metodologia.forEach(k => { out += '- ' + k + '\n'; });
    }

    // ── 7. WYWOŁANIA MODUŁÓW SILNIKA ───────────────────────────
    if(meta && Array.isArray(meta.wywolania) && meta.wywolania.length){
      out += '\n## WYMAGANE WYWOŁANIA MODUŁÓW SILNIKA\n';
      meta.wywolania.forEach(w => { out += '- `' + w + '`\n'; });
    }

    // ── 8. PROGI SPECYFICZNE TEGO AGENTA ──────────────────────
    if(meta && Array.isArray(meta.progi_specyficzne) && meta.progi_specyficzne.length){
      out += '\n## PROGI LICZBOWE TEGO AGENTA (twarde, walidowane)\n';
      meta.progi_specyficzne.forEach(pr => { out += '- ' + pr + '\n'; });
    }

    // ── 9. ZADANIE + FORMAT WYJŚCIA ────────────────────────────
    out += '\n## ZADANIE\n' + body + '\n';

    // ── 10. WYMAGANY FORMAT WYJŚCIA (markdown) ─────────────────
    if(presetSekcje.length){
      out += '\n## WYMAGANY FORMAT WYJŚCIA (markdown)\n';
      out += 'Zwróć JEDEN dokument markdown ze WSZYSTKIMI poniższymi sekcjami w dokładnie tej kolejności. Każda sekcja zaczyna się od nagłówka `## NAZWA_SEKCJI` (bez emoji, bez ozdobników). Treść sekcji wewnątrz — listą punktowaną lub akapitami. Aplikacja HUB parsuje sekcje po nagłówkach — nie zmieniaj nazw.\n\n';
      out += '**Wymagane sekcje:**\n';
      presetSekcje.forEach(sec => { out += '- `## ' + sec + '`\n'; });
      out += '\n**Konwencja zapisu wewnątrz sekcji:**\n';
      out += '- listy punktowane: `- ` na początku linii\n';
      out += '- daty: `YYYY-MM-DD`\n';
      out += '- dowody: `D-XX | k.NN` (pinpoint dokumentu)\n';
      out += '- przepisy: `art. N § M Akt` (np. `art. 286 § 1 KK`)\n';
      out += '- orzeczenia: `SYGNATURA · sąd · data · teza`\n';
      out += '- siła zarzutu: `[siła: 1-5]` na końcu pozycji\n';
      out += '- ryzyko: `[poziom: niskie|średnie|wysokie|krytyczne]`\n';
    }

    // ── 11. SAMOKONTROLA PRZED ZWROTEM ─────────────────────────
    if(meta && Array.isArray(meta.samokontrola) && meta.samokontrola.length){
      out += '\n## SAMOKONTROLA PRZED ZWROTEM ODPOWIEDZI\n';
      out += 'Zanim zwrócisz odpowiedź — odpowiedz sobie na poniższe pytania. Jeśli choć jedno odpowiedź "nie" — **wróć i popraw**.\n';
      meta.samokontrola.forEach(s => { out += '- [ ] ' + s + '\n'; });
    }

    // ── 12. ZAKAZY (DanacoStyl) ─────────────────────────────────
    out += '\n## ZAKAZY STYLISTYCZNE (DanacoStyl, Gate 6)\n';
    out += '- ZAKAZ zwrotów hedgingu: `wydaje się`, `być może`, `prawdopodobnie`, `można uznać`, `nie wykluczone` (max ' + s.hedging_max + ' wystąpień w całej odpowiedzi)\n';
    out += '- ZAKAZ placeholderów typu `[do uzupełnienia]`, `HIPOTEZA_ORZECZNICZA`, `XXX` w finalnej odpowiedzi (poza wyraźnie oznaczonymi brakami akt)\n';
    out += '- ZAKAZ cytowania orzeczeń BEZ wcześniejszego wywołania `wzmocnij()` / `znajdz_linie_orzecznicze()` — sygnatura musi istnieć w bazie LEX\n';
    out += '- ZAKAZ tez bez pinpointu D-XX (FAKT_NIEUDOWODNIONY = blokada KRYTYCZNA w Gate 2)\n';

    // ── 12b. CUSTOM INSTRUKCJE Z KONFIGURACJI CRS (settings.json) ─
    // Domyślne instrukcje operatora zapisane w sekcji "Konfiguracja prompt" → settings.crs.agenci[X].instrukcje
    const customCfg = presetKey ? getCustomInstrukcje(presetKey) : '';
    if(customCfg){
      out += '\n## INSTRUKCJE DOMYŚLNE OPERATORA (z konfiguracji silnika)\n' + customCfg + '\n';
    }

    // ── 13. DODATKOWE INSTRUKCJE OPERATORA (ad-hoc z modala) ──
    if(extra){
      out += '\n## DODATKOWE INSTRUKCJE OPERATORA (ad-hoc dla tego wywołania)\n' + extra + '\n';
    }

    // ── 14. STOPKA ─────────────────────────────────────────────
    // Tryb pracy z konfiguracji CRS (STANDARD/EMERGENCY/PREVIEW/PRODUKCJA/AUDYT)
    const trybPracy = getTrybPracy(vc);
    const rezimProc = getRezim(vc);
    out += '\n---\n';
    out += '_Wygenerowano przez Danaco HUB · ' + nowISO() + '_\n';
    out += '_Sprawa: ' + (c.sygnatura || c.folder) + ' · Rygor: ' + r + ' · Reżim: ' + rezimProc + ' · Tryb: ' + trybPracy + ' · Preset: ' + (presetKey||'—') + '_\n';

    return out;
  }

  function buildBaseContext(c, vc){
    const kd = (vc && vc.klient_dane) || {};
    const sd = (vc && vc.sprawa_dane) || {};
    const docs = (vc && vc.dokumenty) || [];
    const sf = (vc && vc.stan_faktyczny) || [];
    const zar = (vc && vc.zarzuty) || [];
    const dow = (vc && vc.dowody) || [];
    const strat = (vc && vc.strategia) || [];
    const ryz = (vc && vc.ryzyka) || [];
    const ter = (vc && vc.terminy) || [];
    const todo = (vc && vc.todo) || [];
    const orz = (vc && vc.orzecznictwo) || [];
    const dziennik = (vc && vc.dziennik) || [];
    const pisma = (vc && vc.pisma) || [];
    const sesje = (vc && vc.sesje_claude) || [];

    let s = '# KONTEKST SPRAWY · ' + (c.sygnatura || c.folder) + '\n\n';
    s += '## IDENTYFIKACJA\n';
    s += '- Sygnatura: ' + (c.sygnatura||'—') + '\n';
    s += '- Sąd / Organ: ' + (c.sad||c.organ||'—') + (sd.wydzial?' · '+sd.wydzial:'') + '\n';
    s += '- Sędzia / referent: ' + (sd.sedzia||'—') + '\n';
    s += '- Rodzaj sprawy: ' + (c.rodzaj||'—') + ' · reżim: **' + (c.rezim||'—') + '**\n';
    s += '- Strona / uczestnik: ' + ((kd.typ==='firma'?kd.firma:((kd.imie||'')+' '+(kd.nazwisko||''))).trim() || c.klient || '—') + ' (rola: ' + (c.rola||'—') + ')\n';
    if(kd.pesel||kd.nip) s += '- ' + (kd.typ==='firma'?'NIP':'PESEL') + ': ' + (kd.pesel||kd.nip) + '\n';
    if(kd.adres) s += '- Adres do doręczeń: ' + [kd.adres,(kd.kod_pocztowy||'')+' '+(kd.miasto||'')].filter(x=>x.trim()).join(', ') + '\n';
    s += '- Strona przeciwna: ' + (c.strona_przeciw||'—') + ((sd.pelnomocnik_przeciw)?' (pełn. '+sd.pelnomocnik_przeciw+')':'') + '\n';
    s += '- WPS: ' + (sd.wps||'n/d') + '\n';
    s += '- Etap procesowy: ' + (c.etap||'—') + ' · status: ' + (sd.status_sprawy||'aktywna') + '\n';
    if(sd.data_wszczecia) s += '- Wszczęcie: ' + sd.data_wszczecia + '\n';

    if(docs.length){
      s += '\n## DOKUMENTY W AKTACH ('+docs.length+')\n';
      s += '_Lista dokumentów to METADANE. **Pełna treść każdego dokumentu jest dołączona NIŻEJ w sekcji `# ZAŁĄCZNIK · PEŁNA TREŚĆ AKT SPRAWY`** (jeśli operator pobrał brief w wariancie "Brief + treść akt"). Używaj identyfikatorów D-XX z poniższej listy w pinpointach. Numery stron PDF oznaczone w treści `--- str. N ---`._\n\n';
      docs.forEach(d=>{
        s += '- **'+d.id+'** ['+d.cat+'] '+d.nazwa+' ('+(d.data_modyfikacji||'—')+', '+(d.rozmiar_kb||0)+' KB)';
        if(d.kluczowy) s += ' ★';
        if(d.pismo_typ) s += ' · typ: '+d.pismo_typ;
        if(d.watek_id) s += ' · wątek: '+d.watek_id;
        s += '\n';
      });
      s += '\n_Jeśli brak sekcji `# ZAŁĄCZNIK` — operator pobrał tylko brief. Wtedy zaznacz w odpowiedzi co da się odtworzyć z metadanych vs co wymaga lektury dokumentu (`do weryfikacji w dokumencie`). NIE zmyślaj treści._\n';
    }
    if(sf.length){
      s += '\n## DOTYCHCZASOWY STAN FAKTYCZNY ('+sf.length+')\n';
      sf.forEach(x=>{ s += '- '+(x.data||'—')+' | '+(x.fakt||x.t||'')+(x.pinpoint?' ('+x.pinpoint+')':'')+'\n'; });
    }
    if(zar.length){
      s += '\n## DOTYCHCZASOWE ZARZUTY ('+zar.length+')\n';
      zar.forEach(z=>{ s += '- '+(z.nr||'?')+'. '+(z.podstawa||'')+' — '+(z.tresc||'')+'\n'; });
    }
    if(dow.length){
      s += '\n## DOWODY KLUCZOWE ('+dow.length+')\n';
      dow.forEach(d=>{ s += '- '+(d.id||'?')+' | '+(d.nazwa||'')+' — '+(d.rola||'')+'\n'; });
    }
    if(strat.length){
      s += '\n## DOTYCHCZASOWA STRATEGIA\n';
      strat.forEach(st=>{ s += '- '+(st.wariant||'?')+' (p='+(st.prawdopodobienstwo||'—')+'): '+(st.cel||'')+'\n'; });
    }
    if(ryz.length){
      s += '\n## DOTYCHCZASOWE RYZYKA\n';
      ryz.forEach(r=>{ s += '- ['+(r.poziom||'średnie')+'] '+(r.opis||'')+'\n'; });
    }
    if(ter.length){
      s += '\n## OBECNE TERMINY ('+ter.length+')\n';
      ter.forEach(t=>{ s += '- '+(t.data||'—')+' | '+(t.rodzaj||t.typ||'')+' | '+(t.opis||t.label||'')+'\n'; });
    }
    if(todo.filter(t=>!t.zakonczone).length){
      s += '\n## OTWARTE ZADANIA OPERATORA\n';
      todo.filter(t=>!t.zakonczone).forEach(t=>{ s += '- '+(t.deadline||'—')+' ['+(t.priorytet||'sredni')+'] '+(t.tresc||'')+'\n'; });
    }
    if(orz.length){
      s += '\n## ZGROMADZONE ORZECZNICTWO ('+orz.length+')\n';
      orz.forEach(o=>{ s += '- '+(o.sygnatura||'?')+' | '+(o.sad||'')+' | '+(o.teza||'').slice(0,200)+'\n'; });
    }
    if(dziennik.length){
      s += '\n## OSTATNIE CZYNNOŚCI W SPRAWIE (max 10)\n';
      dziennik.slice().sort((a,b)=>(b.data||'').localeCompare(a.data||'')).slice(0,10).forEach(d=>{
        s += '- '+(d.data||'—')+' | '+(d.typ||'')+' | '+(d.opis||'')+'\n';
      });
    }
    if(pisma.length){
      s += '\n## PISMA W SPRAWIE ('+pisma.length+')\n';
      pisma.forEach(p=>{ s += '- '+(p.id||'?')+' | '+(p.tytul||p.typ||'')+' | '+(p.status||'draft')+' | '+(p.data||'')+'\n'; });
    }
    if(sesje.length){
      s += '\n## OSTATNIE SESJE Z CLAUDE.AI (audit trail, max 5)\n';
      sesje.slice(-5).forEach(s2=>{ s += '- '+(s2.data||'').slice(0,16)+' | '+(s2.preset||s2.preset_lab||'')+' | '+(s2.status||'')+'\n'; });
    }
    return s;
  }

  // Eksport publiczny
  window.__PROTOKOL_PRESETY = PRESETY;
  window.__PROTOKOL_PROGI_LEX = PROGI_LEX;
  window.__PROTOKOL_PROGI_STYL = PROGI_STYL;
  window.__buildProtokolContext = buildBaseContext;
  window.__getRygor = getRygor;

  // ═════════════════════════════════════════════════════════════
  //  Modal Eksport kontekstu (rozbudowany — z grupami presetów)
  // ═════════════════════════════════════════════════════════════
  // Mapowanie komponentów pluginu danaco-core-crs → najbliższy preset eksportu.
  // Klik w macierzy pipeline (klucze danaco-*) otwiera sensowny preset promptu.
  const KOMPONENT_TO_PRESET = {
    'danaco-orchestrator': 'pelny',          'danaco-rejestr': 'pelny',
    'danaco-tools': 'pelny',                 'danaco-most': 'pelny',
    'danaco-entry': 'danaco-proc',           'danaco-case': 'danaco-proc',
    'danaco-forum': 'danaco-proc',           'danaco-terminy': 'danaco-proc',
    'danaco-update': 'danaco-proc',          'danaco-event': 'danaco-proc',
    'danaco-diagnostic': 'agent-1-mapa',     'danaco-proof': 'agent-1-karta',
    'danaco-lex': 'agent-3-lex',             'danaco-orzecznictwo': 'agent-3-lex',
    'danaco-zgodnosc': 'agent-5-subsumpcja-kreatywna',
    'danaco-ratio': 'agent-4-subsumpcja-klasyczna',
    'danaco-flow': 'agent-5-subsumpcja-kreatywna',
    'danaco-contra': 'agent-6-contra',       'danaco-armata': 'agent-2-dekonstrukcja',
    'danaco-trigger': 'agent-0-orchestrator','danaco-prognoza': 'danaco-strategia',
    'danaco-ugoda': 'danaco-strategia',
    'danaco-studio': 'agent-7-brief',        'danaco-styl': 'agent-8-redaktor',
    'danaco-zabezpieczenie': 'danaco-proc',
    'danaco-gate': 'agent-9-audyt',
    'danaco-reach': 'danaco-egzekucja',      'danaco-doreczenia': 'danaco-proc',
  };

  // Mapowanie preset → sekcja (do zapisu wyniku w właściwym miejscu)
  const PRESET_TO_SECTION = {
    'agent-1-mapa':'mapa','agent-1-karta':'karta',
    'agent-2-dekonstrukcja':'analiza','agent-3-lex':'analiza',
    'agent-4-subsumpcja-klasyczna':'analiza','agent-5-subsumpcja-kreatywna':'analiza',
    'agent-6-contra':'analiza','agent-7-brief':'pisma-sprawy',
    'agent-8-redaktor':'pisma-sprawy','agent-9-audyt':'analiza',
    'agent-0-orchestrator':'analiza','pelny':'mapa',
    'danaco-proc':'analiza','danaco-strategia':'analiza',
    'danaco-mowa':'pisma-sprawy','danaco-egzekucja':'analiza',
    'danaco-koszty':'analiza','danaco-zarzuty':'analiza',
    'danaco-render':'pisma-sprawy','analiza':'analiza','metadane':'mapa',
    'agent-0-dossier':'memorandum',
  };

  window.openProtokolExport = function(presetKey, extra, startTab){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    const vc = getCurrentVaultCase();
    presetKey = presetKey || 'agent-1-mapa';
    if(!PRESETY[presetKey]) presetKey = KOMPONENT_TO_PRESET[presetKey] || 'pelny';
    // Drugi argument (extra) — wstępna treść pola „Dodatkowe instrukcje operatora".
    // Używane przez przyciski ClaudeBtn w sekcjach sprawy (matryca §4 instrukcji).
    const __initExtra = (typeof extra === 'string' && extra.trim()) ? extra : '';

    // ── Walidacja kolejności (FAZA 2.6) ──
    // Sprawdź czy agent jest aktywny w konfiguracji CRS
    if(!isAgentAktywny(presetKey)){
      const labA = (PRESETY[presetKey] && PRESETY[presetKey].lab) || presetKey;
      if(!confirm(`Agent „${labA}" jest WYŁĄCZONY w Konfiguracji prompt.\n\nUruchom mimo to (override)?`)) return;
    }
    // Sprawdź zależności (tylko dla agentów eksperckich, moduły dodatkowe są niezależne)
    const deps = AGENT_DEPS[presetKey] || [];
    const niezakonczone = deps.filter(d => getAgentStatus(vc, d).status !== 'completed');
    if(niezakonczone.length){
      const labA = (PRESETY[presetKey] && PRESETY[presetKey].lab) || presetKey;
      const labDeps = niezakonczone.map(d => (PRESETY[d] && PRESETY[d].lab) || d).join('\n  • ');
      if(!confirm(
        `⚠ Walidacja kolejności silnika CRS\n\n` +
        `Agent „${labA}" wymaga ZAKOŃCZONYCH wcześniejszych agentów:\n  • ${labDeps}\n\n` +
        `Tok systemu Danaco Core CRS ma sekwencję etapów:\n` +
        `Wejście i ramowanie → Diagnostyka akt i dowodu → Prawo i orzecznictwo → Subsumpcja ∥ Argumentacja nieoczywista → Kontrargumentacja → Strategia i prognoza → Brief (akceptacja prowadzącego) → Redakcja pisma → Audyt 0–9.\n\n` +
        `Uruchomić mimo to (force-override)? Zalecane: najpierw dokończyć poprzedzające agenty.`
      )) return;
    }

    // Defensive: usuń poprzedni modal jeśli istnieje (zapobiega problemom z display:none
    // pozostawionym przez wcześniejsze operacje). Świeży modal zawsze pokazuje się poprawnie.
    const old = document.getElementById('protokol-export-modal');
    if(old) old.remove();
    const m = document.createElement('div');
    m.id = 'protokol-export-modal';
    // z-index:calc(var(--dn-warstwa-powiadomienie) + 5) — wyższy niż drag&drop overlay (99999) i custom rygor menu (99999)
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 5);display:flex;align-items:center;justify-content:center;padding:20px';
    document.body.appendChild(m);

    // Grupuj presety
    const grupy = {};
    Object.entries(PRESETY).forEach(([k,v])=>{
      const g = v.grupa || 'Inne';
      if(!grupy[g]) grupy[g] = [];
      grupy[g].push([k,v]);
    });
    const presetOpts = Object.entries(grupy).map(([g, lista]) =>
      `<optgroup label="${esc(g)}">` +
      lista.map(([k,v])=>`<option value="${esc(k)}" ${k===presetKey?'selected':''}>${esc(v.lab)}</option>`).join('') +
      `</optgroup>`
    ).join('');

    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:900px;max-height:94vh;display:flex;flex-direction:column">
        <div class="crm-modal-h">
          <h3>Zlecenie dla Claude Desktop</h3>
          <button class="crm-modal-x" onclick="document.getElementById('protokol-export-modal').remove()">✕</button>
        </div>
        <!-- Zakładki -->
        <div style="display:flex;border-bottom:1px solid var(--border);flex-shrink:0">
          <button id="prot-tab-prompt" style="display:inline-flex;align-items:center;justify-content:center;gap:7px;flex:1;padding:11px 16px;font:600 var(--dn-fs-base) system-ui;border:none;border-bottom:3px solid var(--gold);color:var(--gold-dark);background:var(--card);cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Kopiuj prompt</button>
          <button id="prot-tab-wynik"  style="display:inline-flex;align-items:center;justify-content:center;gap:7px;flex:1;padding:11px 16px;font:600 var(--dn-fs-base) system-ui;border:none;border-bottom:3px solid transparent;color:var(--text-3);background:var(--surface);cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="8 17 12 21 16 17"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.88 18.09A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.29"/></svg>Wklej wynik Claude</button>
        </div>
        <!-- Panel 1: Kopiuj prompt -->
        <div id="prot-panel-prompt" style="display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden">
          <div class="crm-modal-body" style="flex:1;overflow:auto">
            <label class="crm-field"><span>Agent / Moduł silnika</span>
              <select id="prot-preset">${presetOpts}</select>
            </label>
            <div id="prot-preset-info" style="margin:10px 0;padding:12px 14px;background:var(--card);border:1px solid var(--gold);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.5 system-ui"></div>
            <label class="crm-field"><span>Dodatkowe instrukcje operatora (opcjonalnie)</span>
              <textarea id="prot-extra" rows="2" placeholder="np. „Napisz apelację od wyroku z dnia X" lub „Skup się na linii orzeczniczej art. 286 KK"">${esc(__initExtra)}</textarea>
            </label>
            <label class="crm-field"><span>Prompt do skopiowania</span>
              <textarea id="prot-preview" rows="12" style="font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-xs);line-height:1.4" readonly></textarea>
            </label>
            <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:8px;display:flex;justify-content:space-between">
              <span>Długość: <strong id="prot-length">—</strong> znaków</span>
              <span>Rygor: <strong id="prot-rygor">${esc(getRygor(vc))}</strong></span>
            </div>
          </div>
          <div class="crm-modal-foot" style="flex-wrap:wrap;gap:8px">
            <button class="btn ghost" onclick="document.getElementById('protokol-export-modal').remove()">Zamknij</button>
            <button class="btn ghost" id="prot-download-md" title="Pobierz prompt jako plik .md (np. jako załącznik do Claude.ai)" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Pobierz (.md)</button>
            <button class="btn ghost" id="prot-download-full" title="Prompt + pełna treść akt. Claude dostanie kompletny materiał do ekstrakcji faktów z pinpointami." style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>Brief + akta (.md)</button>
            <button class="btn ghost" id="prot-copy-btn" style="display:inline-flex;align-items:center;gap:5px;font-size:var(--dn-fs-base)"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>Kopiuj prompt</button>
            <button class="btn gold" id="prot-most-btn" title="Wyślij zlecenie przez DanacoMost — Claude (silnik CRS) wykona analizę automatycznie z dostępem do pełnych akt" style="display:inline-flex;align-items:center;gap:7px;min-width:200px;font-size:var(--dn-fs-base)"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Wyślij do DanacoMost</button>
          </div>
        </div>
        <!-- Panel 2: Wklej wynik -->
        <div id="prot-panel-wynik" style="display:none;flex-direction:column;flex:1;min-height:0;overflow:hidden">
          <div class="crm-modal-body" style="flex:1;overflow:auto">
            <div style="margin-bottom:16px;padding:12px 16px;background:var(--gold-ghost);border:1px solid var(--border);border-radius:var(--dn-r-sm);font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2)">
              <strong>Jak wkleić wynik:</strong><br>
              1. Skopiuj całą odpowiedź z Claude Desktop (Ctrl+A → Ctrl+C)<br>
              2. Kliknij w pole poniżej i wklej (Ctrl+V)<br>
              3. Kliknij „Zapisz wynik" — aplikacja wyciągnie sekcje i zaktualizuje sprawę
            </div>
            <label class="crm-field"><span>Odpowiedź Claude (wklej poniżej)</span>
              <textarea id="prot-wynik-paste" rows="18" class="fld-textarea" style="font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-xs);line-height:1.5" placeholder="Wklej tutaj pełną odpowiedź Claude..."></textarea>
            </label>
            <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:6px;display:flex;justify-content:space-between;align-items:center">
              <span>Długość: <strong id="prot-wynik-length">0</strong> znaków</span>
              <button class="btn ghost sm" id="prot-wynik-upload-fallback" title="Wgraj plik DOCX/MD z dysku zamiast wklejać tekst" style="font-size:var(--dn-fs-xs);display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>Wgraj plik zamiast tego</button>
            </div>
          </div>
          <div class="crm-modal-foot">
            <button class="btn ghost" onclick="document.getElementById('protokol-export-modal').remove()">Zamknij</button>
            <button class="btn gold" id="prot-wynik-save" style="display:inline-flex;align-items:center;gap:7px;min-width:190px;font-size:var(--dn-fs-base)"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz wynik Claude</button>
          </div>
        </div>
      </div>`;

    function refreshPreview(){
      const preset = document.getElementById('prot-preset').value;
      const extra = document.getElementById('prot-extra').value;
      const p = PRESETY[preset];
      const info = document.getElementById('prot-preset-info');
      if(p){
        let html = '<div style="font:600 var(--dn-fs-base) system-ui;color:var(--gold-dark);margin-bottom:4px">' + esc(p.lab) + '</div>';
        html += '<div style="margin-bottom:6px">' + esc(p.opis) + '</div>';
        if(p.szablon) html += '<div style="font:500 var(--dn-fs-xs) var(--ff-m);color:var(--text-3)">Szablon: <code>' + esc(p.szablon) + '</code></div>';
        if(p.sekcje && p.sekcje.length){
          html += '<div style="margin-top:6px;font:500 var(--dn-fs-xs) system-ui;color:var(--text-3)">Wymagane sekcje odpowiedzi: ' +
                  p.sekcje.map(s=>'<code style="background:var(--gold-ghost);padding:1px 5px;border-radius:var(--dn-r-xs);font-family:var(--ff-m);color:var(--gold-dark)">## '+s+'</code>').join(' ') + '</div>';
        }
        info.innerHTML = html;
      }
      // KLUCZOWE: ustaw globalną przed wywołaniem promptu — engineCall używa jej
      // do podpięcia metadanych z AGENT_META (misja, metodologia, progi, samokontrola).
      // Plus zapamiętujemy ostatni eksportowany preset — hook auto-zapisu artefaktu po imporcie
      // używa tej wskazówki gdy nie da się jednoznacznie wykryć agenta z odpowiedzi Claude.
      window.__ACTIVE_PRESET_KEY = preset;
      window.__ACTIVE_LAST_EXPORT_PRESET = preset;
      const txt = p ? p.prompt(getCurrentCase(), vc, extra) : '';
      document.getElementById('prot-preview').value = txt;
      document.getElementById('prot-length').textContent = txt.length.toLocaleString('pl-PL');
    }
    document.getElementById('prot-preset').onchange = refreshPreview;
    document.getElementById('prot-extra').oninput = refreshPreview;
    refreshPreview();

    // ── Przełączanie zakładek ──
    function __switchTab(tab){
      const isPrompt = tab === 'prompt';
      document.getElementById('prot-panel-prompt').style.display = isPrompt ? 'flex' : 'none';
      document.getElementById('prot-panel-wynik').style.display  = isPrompt ? 'none' : 'flex';
      const tP = document.getElementById('prot-tab-prompt');
      const tW = document.getElementById('prot-tab-wynik');
      tP.style.borderBottom = isPrompt ? '3px solid var(--gold)' : '3px solid transparent';
      tP.style.color = isPrompt ? 'var(--gold-dark)' : 'var(--text-3)';
      tP.style.background = isPrompt ? 'var(--card)' : 'var(--surface)';
      tW.style.borderBottom = isPrompt ? '3px solid transparent' : '3px solid var(--gold)';
      tW.style.color = isPrompt ? 'var(--text-3)' : 'var(--gold-dark)';
      tW.style.background = isPrompt ? 'var(--surface)' : 'var(--card)';
    }
    document.getElementById('prot-tab-prompt').onclick = () => __switchTab('prompt');
    document.getElementById('prot-tab-wynik').onclick  = () => __switchTab('wynik');
    if(startTab === 'wynik') __switchTab('wynik');

    // ── Licznik długości w panelu "Wklej wynik" ──
    document.getElementById('prot-wynik-paste').oninput = () => {
      const len = document.getElementById('prot-wynik-paste').value.length;
      document.getElementById('prot-wynik-length').textContent = len.toLocaleString('pl-PL');
    };

    // ── Fallback: wgraj plik zamiast wklejać ──
    document.getElementById('prot-wynik-upload-fallback').onclick = () => {
      const presetKey2 = document.getElementById('prot-preset').value;
      const agentKey2 = presetKey2;
      const sectionId2 = PRESET_TO_SECTION[presetKey2] || 'analiza';
      document.getElementById('protokol-export-modal').remove();
      if(typeof window.__crsUploadArtefakt === 'function') window.__crsUploadArtefakt(sectionId2, agentKey2);
    };

    // ── Zapisz wynik (tekst wklejony) ──
    document.getElementById('prot-wynik-save').onclick = async () => {
      const text = (document.getElementById('prot-wynik-paste').value || '').trim();
      if(!text){ toast('Wklej odpowiedź Claude przed zapisem','warn'); return; }
      const presetKey2 = document.getElementById('prot-preset').value;
      const agentKey2 = presetKey2;
      const sectionId2 = PRESET_TO_SECTION[presetKey2] || 'analiza';
      const sygnSafe = ((c.sygnatura || c.folder || 'sprawa').replace(/[^A-Za-z0-9_\-]+/g,'_')).slice(0,40);
      const ts = nowISO().replace(/[:.]/g,'-').slice(0,16);
      const filename = sygnSafe + '__' + agentKey2 + '__wynik__' + ts + '.md';
      const blob = new Blob([text], {type:'text/markdown;charset=utf-8'});
      const file = new File([blob], filename, {type:'text/markdown'});
      const btn = document.getElementById('prot-wynik-save');
      btn.disabled = true; btn.textContent = 'Przetwarzam…';
      try {
        const res = await apiUploadArtefakt(c.id, file, agentKey2);
        if(res && res.status === 'ok'){
          const sekcjeKeys = res.sekcje_klucze || [];
          toast(`✓ Wynik zapisany — wykryto ${sekcjeKeys.length} sekcji (agent: ${res.agent_key_used || agentKey2})`, 'ok');
          if(typeof window.__crsApplyParsedToCase === 'function'){
            try { await window.__crsApplyParsedToCase(c.id, {sections: res.sekcje || {}}, res.md_extracted || ''); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-protokol.js:1243'); }
          }
          await __zapiszSekcjeMdDoVault(c.id, sectionId2, res.sekcje || {});
          await reloadVault();
          if(typeof window.crmRenderMapa === 'function' && sectionId2 === 'mapa') window.crmRenderMapa();
          if(typeof window.crmRenderKarta === 'function' && sectionId2 === 'karta') window.crmRenderKarta();
          if(typeof window.crmRenderAnaliza === 'function' && sectionId2 === 'analiza'){
            const sub = __agentKeyToSubTab(res.agent_key_used || agentKey2);
            if(sub && typeof window.switchAnalizaTab === 'function') window.switchAnalizaTab(sub);
            else window.crmRenderAnaliza();
          }
          try { renderArtefaktyList(sectionId2); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-protokol.js:1254'); }
          try { refreshArtCount(sectionId2); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-protokol.js:1255'); }
          document.getElementById('protokol-export-modal').remove();
        }
      } catch(e){ toast('Błąd zapisu: ' + e.message, 'warn'); }
      finally {
        const b2 = document.getElementById('prot-wynik-save');
        if(b2){ b2.disabled = false; b2.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:7px"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz wynik Claude'; }
      }
    };

    document.getElementById('prot-copy-btn').onclick = async () => {
      const txt = document.getElementById('prot-preview').value;
      try {
        await navigator.clipboard.writeText(txt);
        toast('✓ Skopiowano — wklej w Claude Desktop (Ctrl+V), potem wróć na zakładkę „Wklej wynik"','ok');
        await apiAppend(c.id, 'sesje_claude', {
          data: nowISO(),
          preset: document.getElementById('prot-preset').value,
          preset_lab: PRESETY[document.getElementById('prot-preset').value].lab,
          szablon: PRESETY[document.getElementById('prot-preset').value].szablon || null,
          status: 'wyslano',
          dodatkowe_instrukcje: document.getElementById('prot-extra').value || '',
          prompt_dlugosc: txt.length,
          rygor: getRygor(vc),
        });
      } catch(e){ toast('Błąd kopiowania: '+e.message,'warn'); }
    };

    // ── Wyślij do DanacoMost (most-hub bridge) — Claude wykona analizę automatycznie ──
    // Mapowanie preset hub-protokol → preset DanacoMost (kanon 11 + sterujące)
    const PROTOKOL_TO_MOST = {
      'agent-0-orchestrator':'analiza_pelna', 'pelny':'analiza_pelna',
      'agent-1-mapa':'mapa',       'agent-1-karta':'karta',
      'agent-2-dekonstrukcja':'analiza', 'agent-3-lex':'analiza',
      'agent-4-subsumpcja-klasyczna':'analiza', 'agent-5-subsumpcja-kreatywna':'analiza',
      'agent-6-contra':'analiza',
      'agent-7-brief':'pismo',     'agent-8-redaktor':'pismo',
      'agent-9-audyt':'audyt',
      'danaco-strategia':'analiza', 'danaco-mowa':'analiza',
      'danaco-zarzuty':'analiza',   'danaco-koszty':'analiza',
      'danaco-proc':'mapa',         'danaco-egzekucja':'analiza',
      'danaco-render':'pismo',
      'analiza':'analiza_pelna', 'mapa':'mapa', 'karta':'karta',
      'memorandum':'dossier', 'dossier':'dossier', 'pismo':'pismo',
    };
    document.getElementById('prot-most-btn').onclick = async () => {
      const btn = document.getElementById('prot-most-btn');
      const presetKey = document.getElementById('prot-preset').value;
      const extra = document.getElementById('prot-extra').value.trim();
      const mostPreset = PROTOKOL_TO_MOST[presetKey];
      const cf = c.folder || '';
      if(!cf){ toast('Brak folderu sprawy.','warn'); return; }
      if(!mostPreset){
        toast('Preset „' + presetKey + '" nie ma bezpośredniego odpowiednika w moście — użyj „Kopiuj prompt" i uruchom ręcznie.','warn');
        return;
      }
      btn.disabled = true;
      const origLab = btn.innerHTML;
      btn.innerHTML = 'Wysyłam zlecenie…';
      try {
        const parametry = {};
        if(extra) parametry.uwagi = extra;
        const r = await fetch(API + '/api/inbox', {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body: JSON.stringify({case_folder: cf, sygnatura: c.sygnatura || cf, preset: mostPreset, parametry})
        });
        if(r.ok || r.status === 201 || r.status === 202){
          const lab = (PRESETY[presetKey] && PRESETY[presetKey].lab) || presetKey;
          toast('✓ Zlecenie „' + lab + '" (→ ' + mostPreset + ') wysłane do Danaco Most — Claude wykona analizę automatycznie i odpisze do HUB.', 'ok');
          await apiAppend(c.id, 'sesje_claude', {
            data: nowISO(), preset: presetKey, preset_lab: (PRESETY[presetKey]||{}).lab,
            most_preset: mostPreset, status: 'wyslano_most',
            rygor: getRygor(vc), uwagi: extra || '',
          });
          document.getElementById('protokol-export-modal').remove();
        } else {
          const txt = await r.text();
          toast('Błąd zapisu zlecenia (HTTP ' + r.status + '): ' + txt.slice(0,120),'warn');
          btn.disabled = false; btn.innerHTML = origLab;
        }
      } catch(e){ toast('Błąd sieci: ' + e.message,'warn'); btn.disabled = false; btn.innerHTML = origLab; }
    };

    // ── Pobierz brief jako plik .md (do załączenia w Claude.ai jako dokument) ──
    document.getElementById('prot-download-md').onclick = async () => {
      const txt = document.getElementById('prot-preview').value;
      const presetKey = document.getElementById('prot-preset').value;
      const sygnSafe = ((c.sygnatura || c.folder || 'sprawa').replace(/[^A-Za-z0-9_\-]+/g,'_')).slice(0,40);
      const ts = nowISO().replace(/[:.]/g,'-').slice(0,16);
      const filename = sygnSafe + '__' + presetKey + '__' + ts + '.md';
      // Zapisz blob → wymuś pobranie
      try {
        const blob = new Blob([txt], {type:'text/markdown;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast('Pobrano: ' + filename,'ok');
        // Audit trail w sesjach Claude
        await apiAppend(c.id, 'sesje_claude', {
          data: nowISO(), preset: presetKey,
          preset_lab: PRESETY[presetKey].lab,
          status: 'pobrano_md',
          plik: filename,
          prompt_dlugosc: txt.length,
          rygor: getRygor(vc),
        });
      } catch(e){ toast('Błąd zapisu: '+e.message,'warn'); }
    };

    // prot-open-claude usunięty — zastąpiony przez 2-zakładkowy przepływ (tab "Wklej wynik")

    // ── Pobierz Brief + TREŚĆ AKT (rozwiązuje problem "Claude nie ma treści dokumentów") ──
    // Serwer ekstraktuje plain text z każdego DOCX/PDF i scalamy z promptem w jeden plik .md.
    // To pozwala Claude'owi na realne ekstrakcję faktów z pinpointami D-XX/k.NN.
    document.getElementById('prot-download-full').onclick = async () => {
      const btn = document.getElementById('prot-download-full');
      const origLab = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = 'Pobieram treść akt z serwera...';
      try {
        const promptTxt = document.getElementById('prot-preview').value;
        const presetKey = document.getElementById('prot-preset').value;
        // Pobierz treść akt z serwera
        const r = await fetch('/api/case/'+encodeURIComponent(c.id)+'/akta-tekst.md');
        if(!r.ok){
          if(r.status === 404){
            // Najczęstsza przyczyna: serwer nie zrestartowany po dodaniu endpointu.
            toast('Endpoint /akta-tekst.md zwraca 404 — ZRESTARTUJ SERWER (Ctrl+C i ponownie python serwer_hub.py). Nowy endpoint dodano w kodzie, ale stary proces serwera go nie zna.','warn');
            // Dodatkowo wyświetl trwały modal z instrukcją (toast może zniknąć)
            alert('Brak endpointu /akta-tekst.md na serwerze (HTTP 404).\n\nROZWIĄZANIE:\n1. Zatrzymaj serwer (Ctrl+C w konsoli gdzie chodzi serwer_hub.py)\n2. Uruchom ponownie: python serwer_hub.py\n3. Spróbuj jeszcze raz pobrać "Brief + treść akt"\n\nPython HTTP serwer nie auto-reloaduje kodu — zmiany w pliku wymagają restartu.');
          } else {
            toast('Nie udało się pobrać treści akt (HTTP '+r.status+')','warn');
          }
          btn.disabled = false; btn.innerHTML = origLab;
          return;
        }
        const aktaTxt = await r.text();
        // Sklej: brief prompt + separator + treść akt
        const combined =
          promptTxt + '\n\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
          '# ZAŁĄCZNIK · PEŁNA TREŚĆ AKT SPRAWY\n' +
          '\n' +
          '_Poniżej znajduje się pełna zekstraktowana treść wszystkich dokumentów z akt sprawy._\n' +
          '_Wykorzystaj ją jako MATERIAŁ ŹRÓDŁOWY do wykonania zadania powyżej._\n' +
          '_Każdy dokument oznaczony nagłówkiem `### D-XX · nazwa` — używaj tych identyfikatorów_\n' +
          '_w pinpointach (D-01, D-02 itd.). Numery stron PDF oznaczone `--- str. N ---`._\n' +
          '\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
          '\n' + aktaTxt;
        // Wygeneruj plik
        const sygnSafe = ((c.sygnatura || c.folder || 'sprawa').replace(/[^A-Za-z0-9_\-]+/g,'_')).slice(0,40);
        const ts = nowISO().replace(/[:.]/g,'-').slice(0,16);
        const filename = sygnSafe + '__' + presetKey + '__BRIEF_PLUS_AKTA__' + ts + '.md';
        const blob = new Blob([combined], {type:'text/markdown;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast('Pobrano: ' + filename + ' (' + Math.round(combined.length/1024) + ' KB)','ok');
        // Audit trail
        await apiAppend(c.id, 'sesje_claude', {
          data: nowISO(), preset: presetKey,
          preset_lab: PRESETY[presetKey].lab,
          status: 'pobrano_brief_plus_akta',
          plik: filename,
          prompt_dlugosc: promptTxt.length,
          akta_dlugosc: aktaTxt.length,
          razem_dlugosc: combined.length,
          rygor: getRygor(vc),
        });
      } catch(e){
        toast('Błąd: '+e.message,'warn');
      } finally {
        btn.disabled = false; btn.innerHTML = origLab;
      }
    };
  };

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Akta sprawy
  // ═════════════════════════════════════════════════════════════
  // ZMIANA 2026-05-25: sekcja Akta sprawy (per-case) deleguje renderowanie do hub-docs.js
  // (mountForCase) — używa tych samych komponentów co globalne Dokumenty, ale z pre-scope=case.
  // Toolbar renderMain z hub-docs.js zawiera już WSZYSTKIE przyciski gdy isCaseScope=true:
  // Streszczenia całej sprawy · Graf powiązań · Spis akt (DOCX) · ZIP sprawy
  // + pełne filtry kategorii + sortowanie + quick filters + bulk actions + Claude prompts.
  // BRAK dodatkowych pasków/banerów — całość pochodzi z hub-docs.js. Czysty widok.
  window.crmRenderAktaSprawy = function(){
    const target = document.getElementById('akta-sprawy-container');
    if(!target) return;
    const c = getCurrentCase();
    if(!c){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }

    // Tylko host dla hub-docs.js — bez własnych pasków, bez banerów.
    target.innerHTML = `<div id="docs-repo-case-host"></div>`;

    if(typeof window.docsRepoMountForCase === 'function'){
      window.docsRepoMountForCase(c.folder, 'docs-repo-case-host');
    } else {
      document.getElementById('docs-repo-case-host').innerHTML =
        '<div class="crm-empty">Moduł hub-docs.js niedostępny — wybierz „Dokumenty" w sidebarze i przefiltruj po tej sprawie.</div>';
    }
  };

  // ZACHOWANA stara funkcja jako helper — wywoływana z innych miejsc (np. dekonstrukcja),
  // ale niepowiązana z #akta-sprawy. Renderuje 6-wymiarową dekonstrukcję Agent-2 w dowolnym celu.
  window.crmRenderDekonstrukcjaAkt = function(targetId){
    const target = document.getElementById(targetId);
    if(!target) return;
    const vc = getCurrentVaultCase();
    if(!vc) return;
    target.innerHTML = `
      ${(function(){
        // ── Dekonstrukcja Agent-2 (6 wymiarów) ──
        const d6 = vc.dekonstrukcja || {};
        const DIMS = [
          {k:'faktyczna',     l:'Faktyczna',     d:'fakty stwierdzone vs sporne'},
          {k:'normatywna',    l:'Normatywna',    d:'normy procesowe i materialne'},
          {k:'dowodowa',      l:'Dowodowa',     d:'siła, dopuszczalność, łańcuch dowodów'},
          {k:'argumentacyjna',l:'Argumentacyjna',d:'most: TEZA→NORMA→AUTORYTET→SKUTEK'},
          {k:'taktyczna',     l:'Taktyczna',    d:'manewry procesowe, terminy, zarzuty'},
          {k:'aksjologiczna', l:'Aksjologiczna',d:'zasady ogólne, słuszność, wartości'},
        ];
        const total = DIMS.reduce((s,x)=>s+((Array.isArray(d6[x.k])?d6[x.k].length:0)),0);
        const stCls = total>=18 ? 'tag-active' : total>=10 ? 'tag-waiting' : 'tag-urgent';
        const stLab = total>=18 ? 'PASS Bramka 2 · Dowód' : total>=10 ? 'częściowo' : 'pending';
        return '<div class="crm-card" style="margin-top:16px">'+
          '<div class="crm-card-h"><h3>Dekonstrukcja akt · 6 wymiarów <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">Danaco Diagnostic · Advocatus dissecans · próg ≥18 znalezisk</span></h3>'+
          '<span class="tag '+stCls+'">'+total+' znalezisk · '+stLab+'</span></div>'+
          '<div class="kpi-row" style="margin-bottom:14px;grid-template-columns:repeat(3,1fr)">'+
            DIMS.map(D=>{
              const arr = Array.isArray(d6[D.k]) ? d6[D.k] : [];
              const cls = arr.length>=3?'green':arr.length>=1?'amber':'red';
              return '<div class="kpi" style="padding:10px"><div class="kpi-label" style="font-size:var(--dn-fs-xs)">'+esc(D.l)+'</div><div class="kpi-value" style="font-size:var(--dn-fs-2xl)">'+arr.length+'</div><div class="kpi-sub '+cls+'" style="font-size:var(--dn-fs-xs)">'+esc(D.d)+'</div></div>';
            }).join('')+
          '</div>'+
          DIMS.map(D=>{
            const arr = Array.isArray(d6[D.k]) ? d6[D.k] : [];
            if(!arr.length) return '';
            return '<details style="margin:6px 0"><summary style="font:600 var(--dn-fs-sm) system-ui;cursor:pointer;color:var(--text-2)">'+esc(D.l)+' ('+arr.length+')</summary>'+
              arr.map(x=>'<div style="padding:6px 0 6px 14px;border-bottom:1px solid var(--border-subtle);font:400 var(--dn-fs-sm)/1.5 system-ui">'+esc(typeof x==='string'?x:(x.opis||x.teza||JSON.stringify(x)))+'</div>').join('')+
            '</details>';
          }).join('')+
          (total===0 ? '<div class="crm-empty">Brak dekonstrukcji. Kliknij <em>Danaco Diagnostic · Advocatus dissecans — Dekonstrukcja</em> u góry — Claude wygeneruje min. 18 znalezisk w 6 wymiarach.</div>' : '')+
        '</div>';
      })()}
    `;
  };

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Materiały LEX — DELEGOWANE do hub-lex.js (renderLexCase)
  //  Ten renderer (oparty na vc.orzecznictwo/przepisy_bazowe/komentarze_lex/lex_trace)
  //  został zastąpiony pełną biblioteką LEX z hub-lex.js, która obsługuje wgrywanie
  //  plików PDF/DOCX, tworzenie tekstów, cytowanie, streszczenia Claude i analizę
  //  w kontekście sprawy.
  // ═════════════════════════════════════════════════════════════
  window.crmRenderLexSprawa = function(){
    // Deleguj do nowego renderera z hub-lex.js
    if(typeof window.renderLexCase === 'function' && window.CURRENT_CASE){
      const cc = window.CURRENT_CASE;
      const folder = cc.folder || cc.id;
      if(folder){
        try { window.renderLexCase(folder); return; } catch(e){ console.warn('[protokol→lex] renderLexCase fail:', e); }
      }
    }
    // Fallback do legacy renderera (gdy hub-lex.js niezaładowany)
    return window._legacyCrmRenderLexSprawa && window._legacyCrmRenderLexSprawa();
  };
  // Zachowaj stary renderer jako _legacy* na wypadek potrzeby diagnostycznej
  window._legacyCrmRenderLexSprawa = function(){
    const target = document.getElementById('lex-sprawa-container');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    const orz = vc.orzecznictwo || [];
    const linie = Array.isArray(vc.linie_orzecznicze) ? vc.linie_orzecznicze : [];
    const przepisy = Array.isArray(vc.przepisy_bazowe) ? vc.przepisy_bazowe : [];
    const komentarze = Array.isArray(vc.komentarze_lex) ? vc.komentarze_lex : [];
    const lextrace = Array.isArray(vc.lex_trace) ? vc.lex_trace : [];
    const r = getRygor(vc);
    const progi = PROGI_LEX[r];

    // ── Statystyki wywołań LEX_TRACE ──
    const cnt = {pokaz_artykul:0, wzmocnij:0, znajdz_linie:0, pokaz_komentarz:0};
    lextrace.forEach(t=>{
      const op = (t.operacja || t.op || '').toLowerCase();
      if(op.includes('pokaz_art') || op==='pokaz_artykul') cnt.pokaz_artykul++;
      else if(op.includes('wzmocn')) cnt.wzmocnij++;
      else if(op.includes('linie') || op.includes('orzecz')) cnt.znajdz_linie++;
      else if(op.includes('komentarz')) cnt.pokaz_komentarz++;
    });
    const sigPass = (val, prog) => val >= prog ? '<span style="color:var(--green,#4a7a60);font-weight:700">PASS</span>' : '<span style="color:var(--red,#a04040);font-weight:700">poniżej</span>';

    target.innerHTML = `
      <div class="row" style="gap:10px;margin-bottom:18px;flex-wrap:wrap">
        <button class="btn gold sm" onclick="openProtokolExport('agent-3-lex')">Danaco Lex · Inquisitor iuris — Nawigator LEX (progi rygor: ${r})</button>
        <button class="btn ghost sm" onclick="goTab('biblioteka')">Biblioteka LEX (globalna)</button>
      </div>

      <!-- LEX_TRACE — kontrola progów -->
      <div class="crm-card">
        <div class="crm-card-h"><h3>LEX_TRACE · realne wywołania vs progi <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">rygor: „${esc(r)}"</span></h3></div>
        <table style="width:100%;font:400 var(--dn-fs-sm) system-ui;border-collapse:collapse">
          <thead><tr style="border-bottom:1px solid var(--border-subtle)"><th style="text-align:left;padding:6px;font-weight:700;color:var(--text-3)">Operacja</th><th style="text-align:right;padding:6px;color:var(--text-3)">Próg</th><th style="text-align:right;padding:6px;color:var(--text-3)">Wykonano</th><th style="text-align:right;padding:6px;color:var(--text-3)">Status</th></tr></thead>
          <tbody>
            <tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:6px">pokaz_artykul</td><td style="padding:6px;text-align:right">≥ ${progi.pokaz_artykul}</td><td style="padding:6px;text-align:right;font-weight:700">${cnt.pokaz_artykul}</td><td style="padding:6px;text-align:right">${sigPass(cnt.pokaz_artykul, progi.pokaz_artykul)}</td></tr>
            <tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:6px">wzmocnij_argument</td><td style="padding:6px;text-align:right">≥ ${progi.wzmocnij}</td><td style="padding:6px;text-align:right;font-weight:700">${cnt.wzmocnij}</td><td style="padding:6px;text-align:right">${sigPass(cnt.wzmocnij, progi.wzmocnij)}</td></tr>
            <tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:6px">znajdz_linie_orzecznicze</td><td style="padding:6px;text-align:right">≥ ${progi.znajdz_linie}</td><td style="padding:6px;text-align:right;font-weight:700">${cnt.znajdz_linie}</td><td style="padding:6px;text-align:right">${sigPass(cnt.znajdz_linie, progi.znajdz_linie)}</td></tr>
            <tr><td style="padding:6px">pokaz_komentarz</td><td style="padding:6px;text-align:right">≥ ${progi.pokaz_komentarz}</td><td style="padding:6px;text-align:right;font-weight:700">${cnt.pokaz_komentarz}</td><td style="padding:6px;text-align:right">${sigPass(cnt.pokaz_komentarz, progi.pokaz_komentarz)}</td></tr>
          </tbody>
        </table>
        ${lextrace.length===0 ? '<div class="crm-empty" style="margin-top:10px">Brak śladu wywołań LEX. Uruchom Danaco Lex (Inquisitor iuris) — silnik zarejestruje każde wywołanie LEX (pokaz_artykul/wzmocnij/znajdz_linie/pokaz_komentarz) z licznikiem dla potwierdzenia spełnienia progów.</div>' : ''}
      </div>

      <!-- Przepisy bazowe -->
      ${przepisy.length ? `<div class="crm-card">
        <div class="crm-card-h"><h3>Przepisy bazowe · ${przepisy.length}</h3></div>
        ${przepisy.map(p=>`<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) var(--ff-m);color:var(--gold-dark)">${esc(p.art||p.artykul||'?')}${p.akt?' · '+esc(p.akt):''}</div>${p.tresc?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2);margin-top:4px">'+esc(p.tresc)+'</div>':''}${p.znaczenie?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:4px;font-style:italic">Znaczenie: '+esc(p.znaczenie)+'</div>':''}</div>`).join('')}
      </div>` : ''}

      <!-- Komentarze LEX -->
      ${komentarze.length ? `<div class="crm-card">
        <div class="crm-card-h"><h3>Komentarze LEX · ${komentarze.length}</h3></div>
        ${komentarze.map(k=>`<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) var(--ff-m)">${esc(k.autor||'?')}${k.akt?' · '+esc(k.akt):''}${k.art?' · '+esc(k.art):''}</div>${k.teza?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin-top:4px;font-style:italic">'+esc(k.teza)+'</div>':''}</div>`).join('')}
      </div>` : ''}

      <!-- Linie orzecznicze -->
      ${linie.length ? `<div class="crm-card">
        <div class="crm-card-h"><h3>Linie orzecznicze <span style="font-size:var(--dn-fs-xs);color:var(--gold-dark);font-weight:500">Danaco Lex · Inquisitor iuris</span> · ${linie.length}</h3></div>
        ${linie.map(o=>`<div style="padding:12px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) var(--ff-m);color:var(--gold-dark)">${esc(o.sygn||o.sygnatura||'?')}</div><div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">${esc(o.sad||'')}${o.data?' · '+esc(o.data):''}</div><div style="font:400 var(--dn-fs-base)/1.5 system-ui;margin-top:6px;font-style:italic">${esc(o.teza||'')}</div>${o.znaczenie?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:4px">→ '+esc(o.znaczenie)+'</div>':''}</div>`).join('')}
      </div>` : ''}

      <!-- Inne orzeczenia (legacy) -->
      ${orz.length ? `<div class="crm-card">
        <div class="crm-card-h"><h3>Inne zgromadzone orzecznictwo · ${orz.length}</h3></div>
        ${orz.map(o=>`<div style="padding:12px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) var(--ff-m);color:var(--gold-dark)">${esc(o.sygnatura||'?')}</div><div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">${esc(o.sad||'')}${o.data?' · '+esc(o.data):''}</div><div style="font:400 var(--dn-fs-base)/1.5 system-ui;margin-top:6px;font-style:italic">${esc(o.teza||'')}</div></div>`).join('')}
      </div>` : ''}

      ${!linie.length && !przepisy.length && !komentarze.length && !orz.length ? '<div class="crm-empty">Brak materiałów LEX. Kliknij <em>Danaco Lex · Inquisitor iuris — Nawigator LEX</em> u góry — Claude pobierze przepisy bazowe, komentarze i linie orzecznicze, spełniając progi rygoru.</div>' : ''}
    `;
  };

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Notatki — inline edytor + lista z edycją + powiadomienia
  //
  //  Schemat vault.cases[].notatki_sprawy[i]:
  //    { id, tytul, tresc, data (data utworzenia), data_modyfikacji,
  //      przypomnienie (ISO date — kiedy alert) }
  // ═════════════════════════════════════════════════════════════
  window.crmRenderNotatkiSprawy = function(){
    const target = document.getElementById('notatki-sprawy-container');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    const notatki = (vc.notatki_sprawy || []).slice().sort((a,b) => {
      // Po dacie modyfikacji DESC, fallback na datę utworzenia
      const da = a.data_modyfikacji || a.data || '0';
      const db = b.data_modyfikacji || b.data || '0';
      return db.localeCompare(da);
    });

    target.innerHTML = `
      <div class="crm-zarz-form" id="crm-nota-form">
        <div class="crm-zarz-form-h">
          <span class="crm-zarz-form-h-ic">✎</span>
          <span>Nowa notatka</span>
        </div>
        <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end">
          <div style="flex:1;min-width:240px">
            <label class="fld-label">Tytuł (opcjonalnie)</label>
            <input id="crm-nota-tytul" class="fld-input" placeholder="np. Spotkanie z klientem 26.05" autocomplete="off">
          </div>
          <div style="min-width:160px">
            <label class="fld-label">Przypomnij (data)</label>
            <input id="crm-nota-przypomnienie" class="fld-input" type="date" title="Data przypomnienia o tej notatce">
          </div>
        </div>
        <div style="margin-top:10px">
          <label class="fld-label">Treść notatki</label>
          <textarea id="crm-nota-tresc" class="fld-textarea" style="min-height:120px;resize:vertical" placeholder="Twoja prywatna notatka — myśli, obserwacje, ustalenia z klientem, kontekst sprawy. Nie idzie do Claude (chyba że ręcznie skopiujesz)."></textarea>
        </div>
        <div class="row" style="justify-content:flex-end;margin-top:10px;gap:8px">
          <button class="btn ghost sm" onclick="crmNotaReset()">Wyczyść</button>
          <button class="btn gold sm" onclick="crmNotaSave()">+ Zapisz notatkę</button>
        </div>
      </div>

      <div class="row" style="margin:18px 0 10px;align-items:center">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text-2)">Notatki (${notatki.length})</div>
        <span style="margin-left:auto;color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">Prywatne — nie są częścią akt</span>
      </div>
      ${notatki.length ? notatki.map(n=>{
        const dataMod = n.data_modyfikacji && n.data_modyfikacji !== n.data
          ? ` <span style="color:var(--text-4);font-size:var(--dn-fs-xs)">· ed. ${esc(n.data_modyfikacji)}</span>` : '';
        const przypBadge = n.przypomnienie
          ? `<span class="mono" style="font-size:var(--dn-fs-xs);color:var(--gold-dark);margin-left:8px" title="Przypomnienie na ${esc(n.przypomnienie)}">${esc(n.przypomnienie)}</span>`
          : '';
        return `
        <div class="crm-card crm-nota-card">
          <div class="crm-card-h">
            <h3 style="font-size:var(--dn-fs-base);font-family:var(--ff-m);color:var(--text-3);margin:0">${esc(n.data||'—')}${n.tytul?' · <span style="color:var(--text);font-weight:500">'+esc(n.tytul)+'</span>':''}${dataMod}${przypBadge}</h3>
            <div style="display:flex;gap:4px">
              <button class="crm-zarz-act" onclick="crmEditNotatkaSprawy('${esc(n.id)}')" title="Edytuj">✎</button>
              <button class="crm-zarz-act crm-zarz-act-danger" onclick="crmDelNotatkaSprawy('${esc(n.id)}')" title="Usuń"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
            </div>
          </div>
          <div style="font:400 var(--dn-fs-base)/1.65 system-ui;white-space:pre-wrap;color:var(--text)">${esc(n.tresc||'')}</div>
        </div>`;
      }).join('') : '<div class="crm-empty" style="padding:24px;text-align:center;color:var(--text-4);background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)">Brak notatek — wpisz pierwszą w formularzu powyżej.</div>'}
    `;
  };

  // Inline save z formularza
  window.__notaEditId = null;
  window.crmNotaReset = function(){
    window.__notaEditId = null;
    const t = document.getElementById('crm-nota-tytul'); if(t) t.value = '';
    const tr = document.getElementById('crm-nota-tresc'); if(tr) tr.value = '';
    const ph = document.getElementById('crm-nota-przypomnienie'); if(ph) ph.value = '';
    const head = document.querySelector('#crm-nota-form .crm-zarz-form-h span:last-child');
    if(head) head.textContent = 'Nowa notatka';
    const btn = document.querySelector('#crm-nota-form .btn.gold');
    if(btn) btn.textContent = '+ Zapisz notatkę';
  };
  window.crmNotaSave = async function(){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ toast('Wybierz sprawę','warn'); return; }
    const tytul = (document.getElementById('crm-nota-tytul')?.value || '').trim();
    const tresc = (document.getElementById('crm-nota-tresc')?.value || '').trim();
    const przypomnienie = document.getElementById('crm-nota-przypomnienie')?.value || '';
    if(!tresc && !tytul){ toast('Wpisz tytuł lub treść notatki','warn'); return; }
    if(window.__notaEditId){
      const arr = (vc.notatki_sprawy||[]).map(n => n.id === window.__notaEditId
        ? Object.assign({}, n, {tytul, tresc, przypomnienie, data_modyfikacji: todayISO()})
        : n);
      const r = await apiMerge(c.id, {notatki_sprawy: arr});
      if(r){
        toast('Notatka zaktualizowana','ok');
        window.__notaEditId = null;
        await reloadVault();
        crmRenderNotatkiSprawy();
      }
    } else {
      const r = await apiAppend(c.id, 'notatki_sprawy', {
        data: todayISO(), tytul, tresc, przypomnienie,
      });
      if(r){ toast('Notatka zapisana','ok'); await reloadVault(); crmRenderNotatkiSprawy(); }
    }
  };
  window.crmEditNotatkaSprawy = function(id){
    const vc = getCurrentVaultCase(); if(!vc) return;
    const n = (vc.notatki_sprawy||[]).find(x => x.id === id); if(!n) return;
    window.__notaEditId = id;
    const tt = document.getElementById('crm-nota-tytul'); if(tt) tt.value = n.tytul || '';
    const tr = document.getElementById('crm-nota-tresc'); if(tr) tr.value = n.tresc || '';
    const ph = document.getElementById('crm-nota-przypomnienie'); if(ph) ph.value = n.przypomnienie || '';
    const head = document.querySelector('#crm-nota-form .crm-zarz-form-h span:last-child');
    if(head) head.textContent = 'Edycja notatki';
    const btn = document.querySelector('#crm-nota-form .btn.gold');
    if(btn) btn.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:6px"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz zmiany';
    const form = document.getElementById('crm-nota-form');
    if(form) form.scrollIntoView({behavior:'smooth', block:'start'});
    if(tt) tt.focus();
  };
  // Legacy alias
  window.crmAddNotatkaSprawy = function(){
    const tt = document.getElementById('crm-nota-tytul');
    if(tt){ tt.focus(); tt.scrollIntoView({behavior:'smooth', block:'center'}); }
  };
  window.crmDelNotatkaSprawy = async function(id){
    if(!confirm('Usunąć notatkę?')) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    const arr = (vc.notatki_sprawy||[]).filter(n=>n.id!==id);
    const r = await apiMerge(c.id, {notatki_sprawy: arr});
    if(r){ toast('Usunięto','ok'); await reloadVault(); crmRenderNotatkiSprawy(); }
  };

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Terminarz
  // ═════════════════════════════════════════════════════════════
  window.crmRenderTerminarzSprawy = function(){
    const target = document.getElementById('terminarz-sprawy-container');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    const terminy = vc.terminy || [];
    const kalendarium = Array.isArray(vc.kalendarium) ? vc.kalendarium : [];
    const today = new Date(); today.setHours(0,0,0,0);
    const sorted = terminy.slice().sort((a,b)=>(a.data||'9999').localeCompare(b.data||'9999'));
    const przyszle = sorted.filter(t=>t.data && new Date(t.data) >= today);
    const minione = sorted.filter(t=>t.data && new Date(t.data) < today);

    target.innerHTML = `
      <div class="row" style="gap:10px;margin-bottom:18px;flex-wrap:wrap">
        <button class="btn gold sm" onclick="openProtokolExport('danaco-strategia')">DanacoStrategia — plan + timeline</button>
        <button class="btn ghost sm" onclick="openProtokolExport('agent-1-mapa')">Danaco Diagnostic · Inventarium causae — Kalendarium</button>
        <button class="btn ghost sm" onclick="window.crmAddTermin&&crmAddTermin()">+ Termin ręcznie</button>
        <button class="btn ghost sm" onclick="window.openKalkulatorTerminow&&openKalkulatorTerminow()">Kalkulator KPC/KPK</button>
        <button class="btn ghost sm" onclick="window.crmSprawdzKonflikty&&crmSprawdzKonflikty()">⚠ Konflikty</button>
      </div>
      <div class="crm-card">
        <div class="crm-card-h"><h3>Najbliższe terminy (${przyszle.length})</h3></div>
        ${przyszle.length ? renderTermyList(przyszle, today, false) : '<div class="crm-empty">Brak. Klik DanacoStrategia żeby Claude wygenerował.</div>'}
      </div>
      ${minione.length ? `<div class="crm-card">
        <div class="crm-card-h"><h3>Minione (${minione.length})</h3></div>
        ${renderTermyList(minione.slice().reverse(), today, true)}
      </div>` : ''}
      ${kalendarium.length ? `<div class="crm-card">
        <div class="crm-card-h"><h3>Kalendarium sprawy (Danaco Diagnostic · Inventarium causae · ${kalendarium.length} zdarzeń) <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">chronologia faktów z aktów</span></h3></div>
        <div style="position:relative;padding-left:24px;border-left:2px solid var(--border-subtle)">
          ${kalendarium.slice().sort((a,b)=>(a.data||'').localeCompare(b.data||'')).map(k=>`
            <div style="position:relative;padding:10px 0 10px 14px">
              <span style="position:absolute;left:-31px;top:14px;width:10px;height:10px;border-radius:50%;background:var(--gold,#aa8748);box-shadow:0 0 0 3px var(--bg-1,#1a1a1a)"></span>
              <div style="font:600 var(--dn-fs-base) var(--ff-m);color:var(--gold-dark,#8a6820)">${esc(k.data||'—')}</div>
              <div style="font:500 var(--dn-fs-base)/1.5 system-ui;margin-top:2px">${esc(k.zdarzenie||k.opis||'—')}</div>
              ${k.dowod_id?'<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:2px">Dowód: '+esc(k.dowod_id)+'</div>':''}
              ${k.znaczenie?'<div style="font:400 var(--dn-fs-xs)/1.5 system-ui;color:var(--text-3);margin-top:4px;font-style:italic">→ '+esc(k.znaczenie)+'</div>':''}
            </div>
          `).join('')}
        </div>
      </div>` : ''}
    `;
  };

  function renderTermyList(arr, today, past){
    return arr.map(t=>{
      const dni = t.data ? Math.ceil((window.__locD(t.data)-today)/86400000) : null;
      const col = past ? 'var(--text-3)' : (dni!==null && dni<=3?'var(--red)':dni<=7?'var(--red)':dni<=30?'var(--amber)':'var(--text-3)');
      const dniLab = dni===null ? '—' : past ? Math.abs(dni)+' dni temu' : (dni===0?'dziś':dni===1?'jutro':dni+' dni');
      return `<div style="display:flex;gap:14px;padding:10px 0;border-bottom:1px solid var(--border-subtle)">
        <div style="min-width:100px;font:600 var(--dn-fs-base) var(--ff-m);color:${col}">${esc(t.data||'—')}</div>
        <div style="flex:1">
          <div style="font:500 var(--dn-fs-base) system-ui">${esc(t.opis||t.rodzaj||'termin')}</div>
          <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">${esc(t.rodzaj||'—')}${t.godzina?' · '+esc(t.godzina):''}</div>
        </div>
        <div style="font:600 var(--dn-fs-sm) system-ui;color:${col};min-width:80px;text-align:right">${dniLab}</div>
        <button class="nc-del" onclick="window.crmDelEntry&&crmDelEntry('terminy','${esc(t.id)}')">×</button>
      </div>`;
    }).join('');
  }

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Mapa sprawy (Agent-1 · szablon 01)
  // ═════════════════════════════════════════════════════════════
  // Mini-renderer Markdown → HTML (obsługuje: tabele, listy, bold, podstawowe akapity).
  // Używany do fallback'u w sekcjach Mapa/Karta/Analiza gdy artefakt został wgrany jako
  // surowy DOCX/MD (vault.cases[].mapa_sekcje_md) i nie udało się rozparsować do struktur.
  function __mdMiniHtml(md){
    if(!md) return '';
    const lines = String(md).split('\n');
    const out = [];
    let i = 0;
    function isTableRow(s){ return /^\s*\|.*\|\s*$/.test(s); }
    function isTableSep(s){ return /^\s*\|[\s\-:\|]+\|\s*$/.test(s); }
    function inlineFormat(s){
      // bold + italic + inline code, escape HTML
      let t = String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
      return t;
    }
    while(i < lines.length){
      const ln = lines[i];
      // Tabela
      if(isTableRow(ln) && i+1 < lines.length && isTableSep(lines[i+1])){
        const header = ln.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim());
        i += 2;
        const rows = [];
        while(i < lines.length && isTableRow(lines[i])){
          rows.push(lines[i].trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim()));
          i++;
        }
        out.push('<table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base)/1.5 system-ui;margin:8px 0">'
          + '<thead><tr>' + header.map(h=>'<th style="text-align:left;padding:6px 8px;background:var(--bg-1,#0e0e0e);color:var(--gold-dark,#8a6820);font-weight:600;border-bottom:1px solid var(--border)">'+inlineFormat(h)+'</th>').join('') + '</tr></thead>'
          + '<tbody>' + rows.map(r => '<tr>' + r.map(c=>'<td style="padding:6px 8px;border-bottom:1px solid var(--border-subtle);vertical-align:top">'+inlineFormat(c)+'</td>').join('') + '</tr>').join('') + '</tbody>'
          + '</table>');
        continue;
      }
      // Tabela bez nagłówka (single row, no separator) — Claude często generuje key|value w jednym wierszu
      if(isTableRow(ln)){
        const cells = ln.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim());
        out.push('<table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base)/1.5 system-ui;margin:4px 0">'
          + '<tr>' + cells.map((c,idx)=>'<td style="padding:6px 8px;border-bottom:1px solid var(--border-subtle);vertical-align:top'+(idx===0?';color:var(--text-3);width:30%':'')+'">'+inlineFormat(c)+'</td>').join('') + '</tr>'
          + '</table>');
        i++; continue;
      }
      // Lista bullet
      if(/^\s*[-*]\s+/.test(ln)){
        const items = [];
        while(i < lines.length && /^\s*[-*]\s+/.test(lines[i])){
          items.push(lines[i].replace(/^\s*[-*]\s+/,'').trim());
          i++;
        }
        out.push('<ul style="margin:6px 0;padding-left:22px;font:400 var(--dn-fs-base)/1.6 system-ui">' + items.map(x=>'<li>'+inlineFormat(x)+'</li>').join('') + '</ul>');
        continue;
      }
      // Lista numerowana
      if(/^\s*\d+\.\s+/.test(ln)){
        const items = [];
        while(i < lines.length && /^\s*\d+\.\s+/.test(lines[i])){
          items.push(lines[i].replace(/^\s*\d+\.\s+/,'').trim());
          i++;
        }
        out.push('<ol style="margin:6px 0;padding-left:22px;font:400 var(--dn-fs-base)/1.6 system-ui">' + items.map(x=>'<li>'+inlineFormat(x)+'</li>').join('') + '</ol>');
        continue;
      }
      // Nagłówek ### (sekcja Heading2)
      const h3m = /^###\s+(.+)$/.exec(ln);
      if(h3m){
        out.push('<h4 style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin:12px 0 6px">'+inlineFormat(h3m[1])+'</h4>');
        i++; continue;
      }
      // Pusta linia
      if(!ln.trim()){ i++; continue; }
      // Akapit (zwykły tekst — sklejaj kolejne nie-puste linie)
      const para = [ln.trim()];
      i++;
      while(i < lines.length && lines[i].trim() && !isTableRow(lines[i]) && !/^\s*[-*]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i]) && !/^###\s+/.test(lines[i])){
        para.push(lines[i].trim()); i++;
      }
      out.push('<p style="font:400 var(--dn-fs-base)/1.6 system-ui;margin:4px 0">'+inlineFormat(para.join(' '))+'</p>');
    }
    return out.join('');
  }
  // Eksport dla zewn. modułów
  window.__crsMdMiniHtml = __mdMiniHtml;

  // ═════════════════════════════════════════════════════════════
  //  UNIWERSALNY RENDERER — lista artefaktów z inline preview
  //  Wykorzystywany dla: mapa / karta / analiza / memorandum / pisma-sprawy.
  //  Każda sekcja pokazuje TYLKO listę plików DOCX/MD (wersje v1, v2, v3...)
  //  + jeden wybrany plik renderowany inline (iframe dla PDF/HTML/MD, img dla obrazów).
  //  Bez strukturyzowanych paneli (kotwice, gates, sub-zakładki) — proste, jak Akta sprawy.
  // ═════════════════════════════════════════════════════════════
  // Map sekcji → konfiguracja artefaktów (kategoria, agent_key, sub-tytuł)
  function __getArtefactCfgForSection(sectionId){
    const cfg = (window.SECTION_ARTEFAKTY_MAP || {})[sectionId] || null;
    // Fallback dla starych nazw (gdy SECTION_ARTEFAKTY_MAP jeszcze nie udostępniony)
    return cfg || ({
      'mapa':         { kategoria:'mapa',    szablon:'mapa_sprawy',        title_pl:'Mapa sprawy',           agent_key:'agent-1-mapa' },
      'karta':        { kategoria:'karta',   szablon:'karta_kontrolna',    title_pl:'Karta kontrolna',       agent_key:'agent-1-karta' },
      'analiza':      { kategoria:'analiza', szablon:'analiza_prawna',     title_pl:'Analiza prawna',        agent_key:'agent-3-lex' },
      'memorandum':   { kategoria:'dossier', szablon:'memorandum_dossier', title_pl:'Memorandum / Dossier',  agent_key:'agent-0-dossier' },
      'pisma-sprawy': { kategoria:'pismo',   szablon:'pismo_procesowe',    title_pl:'Pisma procesowe',       agent_key:'agent-8-redaktor' },
    })[sectionId] || null;
  }

  // Stan: id wybranego artefaktu do podglądu inline (per sekcja).
  const __SEL_ARTEFAKT = {};  // {sectionId: 'plik_md_or_docx_path'}
  // Wspólny klucz tożsamości artefaktu — MUSI być identyczny przy ustawianiu __SEL_ARTEFAKT
  // (klik wiersza) i przy odczycie (podgląd, druk), inaczej druk drukuje inną wersję niż wybrana.
  const __artKey = (a) => (a && (a.plik_md||a.plik_docx||a.plik_json||a.sciezka||String(a.wersja||''))) || '';

  // Główna funkcja — wstrzykuje listę plików do dynamic-container sekcji
  // (mapa-dynamic-container, karta-dynamic-container, analiza-dynamic-container, ...)
  // ── Dopasowanie artefaktu do sekcji (NAPRAWA audyt 2026-06-17) ───────────────
  // Artefakty z toku zlecenia maja agent = NAZWA PRESETU (mapa_sprawy, karta_kontrolna,
  // analiza, memorandum, dossier, pismo...), a sekcje filtrowaly scisle po agent_key
  // (agent-1-mapa...). Zbiory rozlaczne → 48 artefaktow niewidocznych ("Brak plikow").
  // Matcher obejmuje OBA kontrakty: stary agent-N-X ORAZ nowy preset.
  const __ART_ALIASY = {
    'mapa':         ['mapa', 'agent-1-mapa'],
    'karta':        ['karta', 'agent-1-karta'],
    'memorandum':   ['memorandum', 'dossier', 'agent-0-dossier'],
    'dossier':      ['dossier', 'memorandum', 'agent-0-dossier'],
    'pisma-sprawy': ['pismo', 'brief', 'redaktor', 'agent-7-brief', 'agent-8-redaktor'],
    'analiza':      ['analiza', 'subsumpcj', 'ratio', 'lex', 'kontra', 'contra',
                     'agent-0-orchestrator', 'agent-2', 'agent-3', 'agent-4', 'agent-5', 'agent-6'],
  };
  window.__artMatchSection = function(a, sectionId, cfg){
    const ag  = String((a && a.agent) || '').toLowerCase();
    const pr  = String((a && (a.preset || a.preset_label)) || '').toLowerCase();
    const kat = String((a && a.kategoria) || '').toLowerCase();
    const key  = cfg && cfg.agent_key ? String(cfg.agent_key).toLowerCase() : '';
    const szab = cfg && cfg.szablon   ? String(cfg.szablon).toLowerCase()   : '';
    const ckat = cfg && cfg.kategoria ? String(cfg.kategoria).toLowerCase() : '';
    if(key && ag === key) return true;                       // stary, scisly kontrakt (agent-N-X)
    if(szab && (ag === szab || pr === szab)) return true;    // agent=preset === szablon sekcji (mapa_sprawy...)
    if(ckat && (ag === ckat || kat === ckat)) return true;   // kategoria (dossier, mapa, pismo...)
    const ali = __ART_ALIASY[sectionId] || (key ? [key] : []);
    return ali.some(x => (ag && ag.indexOf(x) >= 0) || (pr && pr.indexOf(x) >= 0));
  };

  window.crmRenderArtefactList = async function(sectionId){
    const cfg = __getArtefactCfgForSection(sectionId);
    if(!cfg) return;

    // Container — może być różny per sekcja
    let target = document.getElementById(sectionId + '-dynamic-container');
    if(!target){
      // Dla #karta tworzymy kontener dynamicznie (legacy)
      const sec = document.getElementById(sectionId);
      if(!sec) return;
      target = document.createElement('div');
      target.id = sectionId + '-dynamic-container';
      sec.appendChild(target);
    }

    const c = getCurrentCase();
    if(!c){
      target.innerHTML = '<div class="crm-empty" style="padding:30px;text-align:center;color:var(--text-3)">Wybierz sprawę.</div>';
      return;
    }

    // Wczytaj listę artefaktów dla tej sprawy
    const all = await apiListArtefakty(c.id);

    // Filtruj per sekcja — dopasowanie aliasowe (preset/agent ↔ sekcja), patrz __artMatchSection.
    // Memorandum (dossier) i Pisma maja wlasne aliasy, wiec nie wciekaja do Analizy.
    const filtered = all.filter(a => window.__artMatchSection(a, sectionId, cfg));

    // Sort: najnowsze najpierw
    filtered.sort((a,b) => (b.data_utworzenia||'').localeCompare(a.data_utworzenia||''));

    if(!filtered.length){
      target.innerHTML = `<div class="crm-empty" style="padding:34px 24px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)">
        <div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px;color:var(--text-2)">Brak plików w sekcji „${esc(cfg.title_pl)}"</div>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3);max-width:600px;margin:0 auto">Wygeneruj plik przez Claude.ai (przycisk powyżej) lub wgraj gotowy DOCX/MD. Każda kolejna wersja zachowuje historię (v1, v2, v3…).</div>
      </div>`;
      return;
    }

    // Wybór aktywnego artefaktu do podglądu — domyślnie najnowsza wersja
    const selKey = __SEL_ARTEFAKT[sectionId];
    let selArt = selKey ? filtered.find(a => __artKey(a) === selKey) : null;
    if(!selArt) selArt = filtered[0];

    // Render: lewa kolumna = lista wersji, prawa = inline preview
    const listHtml = filtered.map(art => {
      const data = (art.data_utworzenia||'').replace('T',' ').slice(0,16);
      const sekcjeCnt = (art.sekcje_klucze || []).length;
      const artKey = __artKey(art);
      const selKey = __artKey(selArt);
      const isActive = artKey === selKey;
      const fmtSize = art.rozmiar_md_zn ? (art.rozmiar_md_zn>1000 ? (art.rozmiar_md_zn/1000).toFixed(1)+' tys. zn.' : art.rozmiar_md_zn+' zn.') : '';
      const canvasName = _sciezka_filename(art.sciezka);
      const canvasExt = canvasName ? canvasName.split('.').pop().toLowerCase() : '';
      return `<div class="crs-art-listitem${isActive?' active':''}" data-art-key="${esc(artKey)}" data-section="${esc(sectionId)}">
        <div class="crs-art-listitem-head">
          <span class="crs-art-listitem-ver">v${esc(String(art.wersja||'?'))}</span>
          <span class="crs-art-listitem-title">${esc(art.title || art.preset_label || cfg.title_pl)}</span>
        </div>
        <div class="crs-art-listitem-meta">
          <span>${esc(data)}</span>
          ${sekcjeCnt ? '<span>· '+sekcjeCnt+' sekcji</span>' : ''}
          ${fmtSize ? '<span>· '+esc(fmtSize)+'</span>' : ''}
          ${art.agent && sectionId==='analiza' ? '<span style="font-family:var(--ff-m);color:var(--text-4)">· '+esc(art.agent)+'</span>' : ''}
        </div>
        <div class="crs-art-listitem-acts">
          ${art.plik_docx ? `<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="${esc(artefakt_file_url(c.id, art.plik_docx))}" target="_blank" title="Pobierz DOCX">DOCX</a>` : ''}
          ${art.plik_pdf ? `<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="${esc(artefakt_file_url(c.id, art.plik_pdf))}" target="_blank" title="Pobierz gotowy PDF">PDF</a>`
            : (art.plik_docx ? `<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="${esc(artefakt_pdf_url(c.id, art.plik_docx))}" target="_blank" title="Konwersja DOCX → PDF (LibreOffice)">Konw. PDF</a>` : '')}
          ${art.plik_md ? `<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="${esc(artefakt_file_url(c.id, art.plik_md))}" download title="Pobierz MD">MD</a>` : ''}
          ${(!art.plik_docx && !art.plik_md && canvasName) ? `<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="${esc(canvas_file_url(c.id, canvasName))}" target="_blank" title="Pobierz plik">${esc(canvasExt.toUpperCase()||'Plik')}</a>` : ''}
          <button class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs)" onclick="event.stopPropagation();window.__crsDeleteArt('${esc(c.id)}','${esc(art.plik_md||art.plik_docx||art.plik_json||art.plik_pdf||'')}','${esc(sectionId)}','${esc(art.typ||'')}','${esc(String(art.wersja!=null?art.wersja:''))}')" title="Usuń"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
        </div>
      </div>`;
    }).join('');

    // Preview pane — renderujemy ORYGINALNY DOCX z pełnym brandingiem Danaco HUB
    // przez bibliotekę docx-preview (zachowuje czcionki, tabele, nagłówki, kolory, marginesy).
    // Fallback: jeśli docx-preview niedostępne (offline / błąd) → PDF (LibreOffice) → MD jako HTML.
    const sygn = (c.sygnatura || c.folder || '').slice(0, 50);
    const headerInfo = `<strong>${esc(cfg.title_pl)}</strong> · ${esc(sygn)} · v${esc(String(selArt.wersja||'?'))} · ${esc((selArt.data_utworzenia||'').replace('T',' ').slice(0,16))}`;

    target.innerHTML = `
      <div class="crs-art-split">
        <div class="crs-art-list-col">
          <div class="crs-art-list-head">
            <span>Wersje (${filtered.length})</span>
          </div>
          <div class="crs-art-list-items">${listHtml}</div>
        </div>
        <div class="crs-art-preview-col">
          <div class="crs-art-preview-head">
            <div class="crs-art-preview-title">${headerInfo}</div>
            <div style="display:flex;gap:4px">
              ${(()=>{const cn=_sciezka_filename(selArt.sciezka);const ce=cn?cn.split('.').pop().toLowerCase():'';
                const pdfHref = selArt.plik_pdf ? artefakt_file_url(c.id, selArt.plik_pdf) : (cn&&ce==='pdf'?canvas_file_url(c.id,cn):'');
                const docxHref = selArt.plik_docx ? artefakt_file_url(c.id, selArt.plik_docx) : (cn&&ce==='docx'?canvas_file_url(c.id,cn):'');
                const mdHref = selArt.plik_md ? artefakt_file_url(c.id, selArt.plik_md) : '';
                return (pdfHref ? `<a class="btn gold sm" href="${esc(pdfHref)}" target="_blank" data-tip="Pobierz PDF">PDF</a>` : '')
                  + (docxHref ? `<a class="btn ghost sm" href="${esc(docxHref)}" target="_blank" data-tip="Pobierz DOCX" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>DOCX</a>` : '')
                  + (!pdfHref && selArt.plik_docx ? `<a class="btn ghost sm" href="${esc(artefakt_pdf_url(c.id, selArt.plik_docx))}" target="_blank" data-tip="Konwersja DOCX → PDF">Konw. PDF</a>` : '')
                  + (mdHref ? `<a class="btn ghost sm" href="${esc(mdHref)}" download data-tip="Pobierz Markdown">MD</a>` : '');
              })()}
              <button class="btn ghost sm" onclick="window.crmPrintArtefakt && window.crmPrintArtefakt('${esc(sectionId)}')" data-tip="Drukuj plik PDF (nie widok aplikacji)">Drukuj</button>
            </div>
          </div>
          <div class="crs-art-preview-docx" id="crs-art-preview-${esc(sectionId)}">
            <div style="padding:40px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Renderuję podgląd DOCX z brandingiem Danaco HUB…</div>
          </div>
        </div>
      </div>
    `;

    // Preview priorytet: PDF (natywny iframe, 100% wierność) → DOCX (docx-preview) → MD (fallback) → sciezka canvas
    const previewEl = document.getElementById('crs-art-preview-'+sectionId);
    if(!previewEl) return;
    const _selCanvasName = _sciezka_filename(selArt.sciezka);
    const _selCanvasExt = _selCanvasName ? _selCanvasName.split('.').pop().toLowerCase() : '';
    if(selArt.plik_pdf){
      // PDF — natywny iframe, najlepsza jakość, branding gwarantowany
      previewEl.innerHTML = `<iframe class="crs-art-preview-pdf-iframe" src="${esc(artefakt_file_url(c.id, selArt.plik_pdf))}#view=FitH" title="Podgląd PDF"></iframe>`;
    } else if(selArt.plik_docx){
      // DOCX — docx-preview.js renderuje w przeglądarce z fallbackiem do MD
      __renderDocxOrFallback(previewEl, artefakt_file_url(c.id, selArt.plik_docx), selArt.plik_md ? artefakt_file_url(c.id, selArt.plik_md) : null);
    } else if(selArt.plik_md){
      __renderMdAsHtml(previewEl, artefakt_file_url(c.id, selArt.plik_md));
    } else if(_selCanvasName && _selCanvasExt === 'pdf'){
      // Artefakt z MCP (sciezka) — PDF z danaco-canvas/
      previewEl.innerHTML = `<iframe class="crs-art-preview-pdf-iframe" src="${esc(canvas_file_url(c.id, _selCanvasName))}#view=FitH" title="Podgląd PDF"></iframe>`;
    } else if(_selCanvasName && _selCanvasExt === 'docx'){
      // Artefakt z MCP — DOCX z danaco-canvas/
      __renderDocxOrFallback(previewEl, canvas_file_url(c.id, _selCanvasName), null);
    } else {
      previewEl.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text-3)">Brak treści do podglądu.</div>';
    }

    // Bind klików na wierszach listy — wybór aktywnego
    target.querySelectorAll('.crs-art-listitem').forEach(el => {
      el.addEventListener('click', () => {
        __SEL_ARTEFAKT[sectionId] = el.dataset.artKey;
        window.crmRenderArtefactList(sectionId);
      });
    });
  };

  // ─── DRUKOWANIE artefaktu — drukuje KONKRETNY plik (PDF/DOCX/MD) ─────
  // Strategia:
  //   1. Jeśli aktualnie wyświetlany jest PDF w iframe → iframe.contentWindow.print()
  //      (drukuje TYLKO zawartość PDF, nie cały interfejs aplikacji)
  //   2. Jeśli PDF nie jest renderowany ale plik PDF istnieje → otwórz nową kartę z #toolbar=1
  //      i auto-trigger print po załadowaniu (operator zobaczy dialog drukowania)
  //   3. Jeśli DOCX (bez PDF) → otwórz w nowej karcie (przeglądarka pobierze lub wyrenderuje)
  //   4. Jeśli MD → wydrukuj kontener .crs-art-preview-md przez print-target CSS
  window.crmPrintArtefakt = function(sectionId){
    const cfg = (window.SECTION_ARTEFAKTY_MAP || {})[sectionId];
    if(!cfg){ toast('Sekcja nieznana','warn'); return; }
    const c = getCurrentCase();
    if(!c){ toast('Brak aktywnej sprawy','warn'); return; }
    // Znajdź wybrany artefakt z aktualnego renderu
    const selKey = __SEL_ARTEFAKT[sectionId];
    if(!selKey){ toast('Nie wybrano wersji do druku','warn'); return; }
    // Pobierz listę artefaktów z vault i znajdź ten o kluczu = data_utworzenia
    const vc = getCurrentVaultCase();
    if(!vc){ toast('Brak danych sprawy','warn'); return; }
    // Dopasowanie po TYM SAMYM kluczu co __SEL_ARTEFAKT (ścieżka pliku), nie po dacie utworzenia
    // — inaczej find() nigdy nie trafia i druk spada do all[0] (inna wersja niż wybrana).
    // Sort malejąco po dacie = ta sama kolejność co lista, więc fallback all[0] = „najnowsza" zgodnie z UI.
    const all = (vc.artefakty || [])
      .filter(a => window.__artMatchSection(a, sectionId, cfg))
      .sort((x,y) => (y.data_utworzenia||'').localeCompare(x.data_utworzenia||''));
    const selArt = all.find(a => __artKey(a) === selKey) || all[0];
    if(!selArt){ toast('Nie znaleziono pliku','warn'); return; }

    // Priorytet 1: PDF iframe w aktualnym widoku
    const iframe = document.querySelector('#crs-art-preview-'+sectionId+' iframe.crs-art-preview-pdf-iframe');
    if(iframe && iframe.contentWindow){
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        return;
      } catch(e){
        console.warn('[print] iframe.print failed:', e);
        // Fallback do otwarcia w nowej karcie
      }
    }

    // Priorytet 2: PDF plik — otwórz w nowej karcie z auto-print
    if(selArt.plik_pdf){
      const url = artefakt_file_url(c.id, selArt.plik_pdf);
      // Otwórz w popupie i trigger print po załadowaniu PDF
      const win = window.open(url, '_blank');
      if(win){
        // Niektóre przeglądarki blokują auto-print z cross-resource, ale dla same-origin powinno działać
        const tryPrint = () => {
          try {
            win.focus();
            win.print();
          } catch(e){
            // Operator może ręcznie Ctrl+P
            console.warn('[print] popup.print failed — manual Ctrl+P needed:', e);
          }
        };
        // PDF musi się załadować przed print; load event może nie odpalić dla iframe
        win.addEventListener('load', () => setTimeout(tryPrint, 500));
        // Fallback timeout — jeśli load się nie odpalił
        setTimeout(tryPrint, 2000);
        toast('Drukuję PDF w nowej karcie…', 'ok');
      } else {
        toast('Przeglądarka zablokowała popup. Pobierz PDF i wydrukuj ręcznie.', 'warn');
      }
      return;
    }

    // Priorytet 3: DOCX — otwórz w nowej karcie (operator wydrukuje z aplikacji DOCX)
    if(selArt.plik_docx){
      window.open(artefakt_file_url(c.id, selArt.plik_docx), '_blank');
      toast('Otwarto DOCX w nowej karcie — wydrukuj z edytora dokumentów', 'ok');
      return;
    }

    // Priorytet 4: MD — wydrukuj kontener preview (fallback rendering)
    const previewEl = document.getElementById('crs-art-preview-'+sectionId);
    if(previewEl){
      // Tymczasowo dodaj klasę print-target tylko na tym elemencie
      document.querySelectorAll('.print-target').forEach(el => el.classList.remove('print-target'));
      previewEl.classList.add('print-target');
      document.body.classList.add('printing-section');
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          previewEl.classList.remove('print-target');
          document.body.classList.remove('printing-section');
        }, 500);
      }, 100);
      return;
    }
    toast('Brak pliku do wydruku','warn');
  };

  // ─── Lazy-load biblioteki docx-preview (CDN) ─────────────────
  // docx-preview renderuje DOCX w przeglądarce z PEŁNYM zachowaniem formatowania
  // (czcionki, kolory, tabele, nagłówki, marginesy, logo, branding Danaco HUB).
  // Wymaga JSZip jako dependency. Obie biblioteki ładowane raz, cache w window.
  let __docxLibPromise = null;
  function __ensureDocxLib(){
    if(window.docx && window.JSZip) return Promise.resolve();
    if(__docxLibPromise) return __docxLibPromise;
    function loadScript(src){
      return new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = res;
        s.onerror = () => rej(new Error('Nie można załadować: '+src));
        document.head.appendChild(s);
      });
    }
    __docxLibPromise = (async () => {
      // JSZip najpierw (zależność docx-preview)
      if(!window.JSZip){
        await loadScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');
      }
      if(!window.docx){
        await loadScript('https://cdn.jsdelivr.net/npm/docx-preview@0.3.6/dist/docx-preview.js');
      }
    })();
    return __docxLibPromise;
  }

  // Render DOCX w przeglądarce (z brandingiem) — fallback do PDF → MD
  async function __renderDocxOrFallback(container, docxUrl, mdUrl){
    try {
      await __ensureDocxLib();
      const r = await fetch(docxUrl, {cache:'no-store'});
      if(!r.ok) throw new Error('HTTP '+r.status);
      const blob = await r.blob();
      container.innerHTML = '';
      // docx-preview opcje: zachowuje style DOCX, sztywne marginesy, podziały stron
      await window.docx.renderAsync(blob, container, null, {
        inWrapper: true,
        ignoreWidth: false,
        ignoreHeight: false,
        ignoreFonts: false,
        breakPages: true,
        ignoreLastRenderedPageBreak: true,
        experimental: false,
        trimXmlDeclaration: true,
        useBase64URL: false,
        renderHeaders: true,
        renderFooters: true,
        renderFootnotes: true,
        renderEndnotes: true,
        renderChanges: false,
      });
    } catch(e){
      console.warn('[docx-preview] błąd renderu, fallback do MD:', e);
      // Fallback do MD jeśli dostępne
      if(mdUrl){
        await __renderMdAsHtml(container, mdUrl, '⚠ Renderer DOCX niedostępny (offline?) — pokazuję wersję MD bez brandingu Danaco HUB.');
      } else {
        container.innerHTML = `<div style="padding:30px;text-align:center;color:var(--text-3);font:400 var(--dn-fs-base)/1.6 system-ui">
          <div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:10px;color:var(--red)">⚠ Nie udało się wyrenderować DOCX</div>
          <div>Przyczyna: ${esc(e.message)}</div>
          <div style="margin-top:14px"><a class="btn gold sm" href="${esc(docxUrl)}" target="_blank" style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>Pobierz DOCX i otwórz w Wordzie</a></div>
        </div>`;
      }
    }
  }

  // Render MD jako HTML (fallback gdy docx-preview niedostępne)
  async function __renderMdAsHtml(container, mdUrl, banner){
    try {
      const r = await fetch(mdUrl, {cache:'no-store'});
      if(!r.ok) throw new Error('HTTP '+r.status);
      const md = await r.text();
      // Skip YAML frontmatter (--- ... ---)
      let mdBody = md;
      const fmMatch = /^---\s*\n[\s\S]*?\n---\s*\n/.exec(md);
      if(fmMatch) mdBody = md.slice(fmMatch[0].length);
      const html = (typeof window.__crsMdMiniHtml === 'function')
        ? window.__crsMdMiniHtml(mdBody)
        : '<pre style="white-space:pre-wrap">'+esc(mdBody)+'</pre>';
      const bannerHtml = banner ? '<div style="padding:10px 14px;background:rgba(170,135,72,0.10);border-left:3px solid var(--gold);font:500 var(--dn-fs-sm) system-ui;color:var(--gold-dark);margin-bottom:14px;border-radius:var(--dn-r-xs)">'+esc(banner)+'</div>' : '';
      container.innerHTML = '<div class="crs-art-md-content">'+bannerHtml+html+'</div>';
    } catch(e){
      container.innerHTML = '<div style="padding:24px;color:var(--red)">Błąd wczytywania: '+esc(e.message)+'</div>';
    }
  }

  // ─── MAPA SPRAWY — uproszczone do listy plików (#41) ─────────
  // Pełen strukturyzowany render (Identyfikacja/Stan faktyczny/Kalendarium/Entity tracking/Timeline-as-Proof)
  // wycofany — generował puste boxy. Teraz tylko prosta lista wersji + inline preview.
  window.crmRenderMapa = function(){
    if(typeof window.crmRenderArtefactList === 'function') window.crmRenderArtefactList('mapa');
  };
  // Stara funkcja zachowana jako _legacyCrmRenderMapa (nieaktywna)
  window._legacyCrmRenderMapa = function(){
    const target = document.getElementById('mapa-dynamic-container');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    const idf = vc.identyfikacja || {};
    const sf = Array.isArray(vc.stan_faktyczny) ? vc.stan_faktyczny : [];
    const kal = Array.isArray(vc.kalendarium) ? vc.kalendarium : [];
    const et = vc.entity_tracking || {};
    const tap = Array.isArray(vc.timeline_as_proof) ? vc.timeline_as_proof : [];
    const synt = vc.synteza_strategiczna || {};
    const arm = vc.armata_glowna || {};
    // Fallback: sekcje MD wgrane bezpośrednio z DOCX/MD (vault.cases[].mapa_sekcje_md)
    const mdSekcje = vc.mapa_sekcje_md || {};
    const hasMdFallback = mdSekcje && Object.keys(mdSekcje).length > 0;
    const hasData = sf.length || kal.length || tap.length || (et.osoby||[]).length || (et.podmioty||[]).length || synt.teza_glowna || arm.tytul || hasMdFallback;

    if(!hasData){
      target.innerHTML = '<div class="crm-empty" style="padding:30px;text-align:center"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Mapa sprawy nie została jeszcze wygenerowana</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3);margin-bottom:14px">Uruchom <strong>Danaco Diagnostic (Inventarium causae)</strong> przyciskiem powyżej. Claude przeanalizuje akta sprawy i zwróci 5 sekcji: <em>Identyfikacja · Stan faktyczny · Kalendarium · Entity tracking · Timeline-as-Proof</em>.<br><br>Po uzyskaniu odpowiedzi z Claude Desktop — kliknij „Wklej wynik" aby zaimportować do aplikacji.</div><button class="btn gold" onclick="openProtokolExport&&openProtokolExport(\'agent-1-mapa\')">Uruchom Danaco Diagnostic → Mapa</button> <button class="btn ghost" onclick="window.__crsWklejWynik&&window.__crsWklejWynik(\'mapa\',\'agent-1-mapa\')" style="margin-left:8px">Wklej wynik</button></div>';
      return;
    }

    // ═══ FALLBACK Z DOCX/MD ═══════════════════════════════════════
    // Gdy mamy surowe MD per sekcja (z uploadu DOCX) — renderuj je
    // niezależnie od tego czy są też strukturyzowane arrays.
    // To rozwiązuje przypadek: user wgrał DOCX z Claude, parser nie wycisnął
    // tabel w arrays, ale operator widzi pełną treść jak w pierwowzorze.
    if(hasMdFallback){
      const MAPA_SECTIONS = [
        ['IDENTYFIKACJA',     '1. Identyfikacja stron i przedmiotu', 'Danaco Diagnostic · Inventarium causae'],
        ['STAN_FAKTYCZNY',    '2. Stan faktyczny',                   'Danaco Diagnostic · Inventarium causae'],
        ['KALENDARIUM',       '3. Kalendarium',                      'Danaco Diagnostic · Inventarium causae'],
        ['ENTITY_TRACKING',   '4. Entity Tracking',                  'Danaco Diagnostic · Inventarium causae'],
        ['TIMELINE_AS_PROOF', '5. Timeline-as-Proof',                'Danaco Diagnostic · Inventarium causae'],
      ];
      let html = '<div style="padding:10px 14px;background:rgba(170,135,72,0.10);border-left:3px solid var(--gold,#aa8748);border-radius:var(--dn-r-xs);margin-bottom:14px;font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2)"><strong>Mapa z artefaktu Claude</strong> — sekcje wyciągnięte z pliku <em>DOCX/MD</em>. Pełna treść, włącznie z tabelami i listami z oryginalnego dokumentu.</div>';
      MAPA_SECTIONS.forEach(([key, title, agent]) => {
        const md = mdSekcje[key];
        if(!md) return;
        html += `<div class="crm-card">
          <div class="crm-card-h"><h3>${esc(title)} <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">${esc(agent)} · ${md.length.toLocaleString('pl-PL')} zn</span></h3></div>
          <div class="mapa-md-content" style="font:400 var(--dn-fs-base)/1.5 system-ui">${__mdMiniHtml(md)}</div>
        </div>`;
      });
      // Pokaż też inne sekcje z DOCX których nie znaliśmy (np. SAMOKONTROLA)
      Object.keys(mdSekcje).forEach(k => {
        if(MAPA_SECTIONS.some(s => s[0] === k)) return;
        html += `<div class="crm-card" style="opacity:0.85">
          <div class="crm-card-h"><h3>${esc(k)} <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">sekcja dodatkowa · ${mdSekcje[k].length.toLocaleString('pl-PL')} zn</span></h3></div>
          <div class="mapa-md-content" style="font:400 var(--dn-fs-base)/1.5 system-ui">${__mdMiniHtml(mdSekcje[k])}</div>
        </div>`;
      });
      // Pokaż armata + synteza jeśli są (np. z Agent-0)
      if(arm.tytul || synt.teza_glowna){
        html += `<div class="crm-card" style="border-left:3px solid var(--gold,#aa8748)">
          <div class="crm-card-h"><h3>6. Armata główna + Synteza strategiczna <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">Danaco Orchestrator · Advocatus principalis</span></h3></div>
          ${synt.teza_glowna ? '<div style="margin-bottom:12px"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4);margin-bottom:4px">Teza główna</div><div style="font:500 var(--dn-fs-base)/1.5 system-ui">'+esc(synt.teza_glowna)+'</div></div>' : ''}
          ${arm.tytul ? '<div style="font:600 var(--dn-fs-base)/1.5 system-ui;color:var(--gold-dark,#8a6820)">'+esc(arm.tytul)+'</div>' : ''}
        </div>`;
      }
      target.innerHTML = html;
      return;
    }

    // ── 1. IDENTYFIKACJA ──
    const idSec = `<div class="crm-card">
      <div class="crm-card-h"><h3>1. Identyfikacja stron i przedmiotu <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">Danaco Diagnostic · Inventarium causae</span></h3></div>
      <table style="width:100%;font:400 var(--dn-fs-base)/1.5 system-ui;border-collapse:collapse">
        <tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:8px;color:var(--text-3);width:32%">Sygnatura</td><td style="padding:8px;font-weight:600">${esc(idf.sygnatura||c.sygnatura||'—')}</td></tr>
        <tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:8px;color:var(--text-3)">Sąd / Organ</td><td style="padding:8px">${esc(idf.sad||c.sad||'—')}</td></tr>
        <tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:8px;color:var(--text-3)">Reżim procesowy</td><td style="padding:8px;font-family:JetBrains Mono,monospace">${esc(idf.rezim||c.rezim||'—')}</td></tr>
        ${(idf.strony && (idf.strony.powod||idf.strony.pozwany)) ? '<tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:8px;color:var(--text-3)">Strony</td><td style="padding:8px">'+(idf.strony.powod?'<strong>Powód/Oskarżyciel:</strong> '+esc(idf.strony.powod)+'<br>':'')+(idf.strony.pozwany?'<strong>Pozwany/Oskarżony:</strong> '+esc(idf.strony.pozwany):'')+'</td></tr>' : ''}
        <tr style="border-bottom:1px solid var(--border-subtle)"><td style="padding:8px;color:var(--text-3)">WPS / wartość przedmiotu</td><td style="padding:8px;font-family:JetBrains Mono,monospace">${esc(idf.wps||'n/d')}</td></tr>
        <tr><td style="padding:8px;color:var(--text-3)">Aktualny etap</td><td style="padding:8px;font-weight:600">${esc(idf.etap||c.etap||'—')}</td></tr>
      </table>
    </div>`;

    // ── 2. STAN FAKTYCZNY ──
    const sfSec = sf.length ? `<div class="crm-card">
      <div class="crm-card-h"><h3>2. Stan faktyczny <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">${sf.length} ustaleń</span></h3></div>
      <ol style="margin:0;padding-left:22px;font:400 var(--dn-fs-base)/1.7 system-ui">
        ${sf.map(s=>{
          const tresc = typeof s==='string' ? s : (s.opis || s.tresc || s.fakt || JSON.stringify(s));
          const status = (typeof s==='object' && s.status) ? ' <span style="font-size:var(--dn-fs-xs);color:var(--text-4)">['+esc(s.status)+']</span>' : '';
          const dowod = (typeof s==='object' && (s.dowod_id||s.dowod)) ? ' <span style="font-size:var(--dn-fs-xs);color:var(--gold-dark,#8a6820);font-family:JetBrains Mono,monospace">→ '+esc(s.dowod_id||s.dowod)+'</span>' : '';
          return '<li style="margin-bottom:6px">'+esc(tresc)+status+dowod+'</li>';
        }).join('')}
      </ol>
    </div>` : '';

    // ── 3. KALENDARIUM ──
    const kalSec = kal.length ? `<div class="crm-card">
      <div class="crm-card-h"><h3>3. Kalendarium <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">${kal.length} zdarzeń</span></h3></div>
      <div style="position:relative;padding-left:24px;border-left:2px solid var(--border-subtle)">
        ${kal.slice().sort((a,b)=>(a.data||'').localeCompare(b.data||'')).map(k=>`
          <div style="position:relative;padding:8px 0 8px 14px">
            <span style="position:absolute;left:-31px;top:12px;width:10px;height:10px;border-radius:50%;background:var(--gold,#aa8748);box-shadow:0 0 0 3px var(--bg-1,#1a1a1a)"></span>
            <div style="font:600 var(--dn-fs-base) var(--ff-m,JetBrains Mono,monospace);color:var(--gold-dark,#8a6820)">${esc(k.data||'—')}</div>
            <div style="font:500 var(--dn-fs-base)/1.5 system-ui;margin-top:2px">${esc(k.zdarzenie||k.opis||'—')}</div>
            ${k.dowod_id?'<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:2px">Dowód: <span style="font-family:JetBrains Mono,monospace">'+esc(k.dowod_id)+'</span></div>':''}
            ${k.znaczenie?'<div style="font:400 var(--dn-fs-xs)/1.5 system-ui;color:var(--text-3);margin-top:3px;font-style:italic">→ '+esc(k.znaczenie)+'</div>':''}
          </div>
        `).join('')}
      </div>
    </div>` : '';

    // ── 4. ENTITY TRACKING ──
    const osoby = Array.isArray(et.osoby) ? et.osoby : [];
    const podmioty = Array.isArray(et.podmioty) ? et.podmioty : [];
    const role = et.role || {};
    const entSec = (osoby.length || podmioty.length) ? `<div class="crm-card">
      <div class="crm-card-h"><h3>4. Entity Tracking <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">${osoby.length} osób · ${podmioty.length} podmiotów</span></h3></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
        <div>
          <div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4);margin-bottom:6px">Osoby</div>
          ${osoby.length ? '<ul style="margin:0;padding-left:18px;font:400 var(--dn-fs-sm)/1.6 system-ui">'+osoby.map(o=>{
            const lab = typeof o==='string'?o:(o.imie_nazwisko||o.imie||o.nazwa||JSON.stringify(o));
            const r = (typeof o==='object'&&o.rola) ? ' <span style="color:var(--gold-dark,#8a6820);font-weight:600">['+esc(o.rola)+']</span>' : '';
            return '<li>'+esc(lab)+r+'</li>';
          }).join('')+'</ul>' : '<div style="color:var(--text-4);font-size:var(--dn-fs-sm)">—</div>'}
        </div>
        <div>
          <div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4);margin-bottom:6px">Podmioty</div>
          ${podmioty.length ? '<ul style="margin:0;padding-left:18px;font:400 var(--dn-fs-sm)/1.6 system-ui">'+podmioty.map(p=>{
            const lab = typeof p==='string'?p:(p.nazwa||p.firma||JSON.stringify(p));
            const r = (typeof p==='object'&&p.rola) ? ' <span style="color:var(--gold-dark,#8a6820);font-weight:600">['+esc(p.rola)+']</span>' : '';
            return '<li>'+esc(lab)+r+'</li>';
          }).join('')+'</ul>' : '<div style="color:var(--text-4);font-size:var(--dn-fs-sm)">—</div>'}
        </div>
      </div>
    </div>` : '';

    // ── 5. TIMELINE AS PROOF ──
    const tapSec = tap.length ? `<div class="crm-card">
      <div class="crm-card-h"><h3>5. Timeline-as-Proof <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">oś czasu jako konstrukcja dowodowa</span></h3></div>
      <div style="font:400 var(--dn-fs-sm)/1.6 system-ui;color:var(--text-3);margin-bottom:10px;font-style:italic">Chronologia, w której każde zdarzenie potwierdza lub falsyfikuje określoną tezę procesową. Element przygotowania do mostu argumentacyjnego.</div>
      ${tap.map((t,i)=>`<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle);display:flex;gap:14px">
        <div style="min-width:90px;font:600 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--gold-dark,#8a6820)">${esc(t.data||t.kiedy||'—')}</div>
        <div style="flex:1">
          <div style="font:500 var(--dn-fs-base)/1.5 system-ui">${esc(t.fakt||t.zdarzenie||t.opis||'—')}</div>
          ${t.teza?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:3px"><strong>Teza:</strong> '+esc(t.teza)+'</div>':''}
          ${t.dowodzi?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--green,#4a7a60);margin-top:3px"><strong>Dowodzi:</strong> '+esc(t.dowodzi)+'</div>':''}
          ${t.falsyfikuje?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--red,#a04040);margin-top:3px"><strong>Falsyfikuje:</strong> '+esc(t.falsyfikuje)+'</div>':''}
        </div>
      </div>`).join('')}
    </div>` : '';

    // ── 6. ARMATA GŁÓWNA + SYNTEZA STRATEGICZNA (z Agent-0) ──
    const armSec = (arm.tytul || arm.norma || synt.teza_glowna) ? `<div class="crm-card" style="border-left:3px solid var(--gold,#aa8748)">
      <div class="crm-card-h"><h3>6. Armata główna + Synteza strategiczna <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">Agent-0 · Orchestrator</span></h3></div>
      ${synt.teza_glowna ? '<div style="margin-bottom:12px"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4);margin-bottom:4px">Teza główna</div><div style="font:500 var(--dn-fs-base)/1.5 system-ui">'+esc(synt.teza_glowna)+'</div></div>' : ''}
      ${arm.tytul ? '<div style="margin-bottom:12px"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4);margin-bottom:4px">Armata</div><div style="font:600 var(--dn-fs-base)/1.5 system-ui;color:var(--gold-dark,#8a6820)">'+esc(arm.tytul)+'</div>'+(arm.norma?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:3px;font-family:JetBrains Mono,monospace">'+esc(arm.norma)+'</div>':'')+(arm.uzasadnienie?'<div style="font:400 var(--dn-fs-base)/1.5 system-ui;margin-top:6px">'+esc(arm.uzasadnienie)+'</div>':'')+'</div>' : ''}
      ${(arm.kotwica_5el && (arm.kotwica_5el.norma||arm.kotwica_5el.fakt)) ? '<div style="background:var(--bg-1,#0e0e0e);padding:10px;border-radius:var(--dn-r-xs)"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4);margin-bottom:6px">Kotwica 5-elementowa</div>'+
        ['norma','prog_uznania','fakt','dowod','skutek'].map(k=>arm.kotwica_5el[k]?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin:3px 0"><strong style="color:var(--gold-dark,#8a6820)">'+k.replace('_',' ').toUpperCase()+':</strong> '+esc(arm.kotwica_5el[k])+'</div>':'').join('')+
      '</div>' : ''}
    </div>` : '';

    target.innerHTML = idSec + sfSec + kalSec + entSec + tapSec + armSec;
  };

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Analiza prawna — 3 podzakładki (Agent-4/5/6)
  // ═════════════════════════════════════════════════════════════
  // Sub-zakładki Analiza prawna (8 — szablony 03-10 silnika):
  //   dekonstrukcja (A-2), lex (A-3), klasyczna (A-4), kreatywna (A-5),
  //   contra (A-6), brief (A-7), redaktor (A-8), audyt (A-9 + A-0)
  let _ANALIZA_TAB = 'klasyczna';

  window.switchAnalizaTab = function(t){
    _ANALIZA_TAB = t;
    document.querySelectorAll('.analiza-tab').forEach(b=>{
      const active = b.getAttribute('data-atab')===t;
      b.style.borderBottomColor = active ? 'var(--gold,#aa8748)' : 'transparent';
      b.style.color = active ? 'var(--text)' : 'var(--text-3)';
      b.classList.toggle('active', active);
    });
    window.crmRenderAnaliza && crmRenderAnaliza();
  };

  // ─── KARTA KONTROLNA — uproszczone do listy plików (#41) ─────
  // Pełen strukturyzowany render (KARTA_KOMPLETNOSC/BRAKI_AKT/DOWODY_ZABEZPIECZONE/PISMA_W_DRODZE/REKOMENDACJA_AKT)
  // wycofany — generował puste boxy. Teraz tylko prosta lista wersji + inline preview.
  window.crmRenderKarta = function(){
    if(typeof window.crmRenderArtefactList === 'function') window.crmRenderArtefactList('karta');
  };
  // Stara funkcja zachowana jako _legacyCrmRenderKarta (na wypadek innego użycia, nieaktywna)
  window._legacyCrmRenderKarta = function(){
    const sec = document.getElementById('karta');
    if(!sec) return;
    // Sprawdź czy kontener istnieje, jeśli nie — wstrzyknij na początek sekcji (przed legacy .kk)
    let target = document.getElementById('karta-dynamic-container');
    if(!target){
      target = document.createElement('div');
      target.id = 'karta-dynamic-container';
      const legacy = sec.querySelector('.kk');
      if(legacy){
        legacy.parentNode.insertBefore(target, legacy);
        // Ukryj legacy hardkodowany content gdy mamy strukturyzowane dane
        legacy.style.display = 'none';
      } else {
        sec.appendChild(target);
      }
    }
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML = '<div class="crm-empty" style="padding:24px;text-align:center;color:var(--text-3)">Wybierz sprawę aby zobaczyć kartę kontrolną.</div>'; return; }

    const k_compl = Array.isArray(vc.karta_kompletnosc) ? vc.karta_kompletnosc : (typeof vc.karta_kompletnosc === 'object' ? Object.entries(vc.karta_kompletnosc||{}) : []);
    const braki = Array.isArray(vc.braki_akt) ? vc.braki_akt : [];
    const dowody = Array.isArray(vc.dowody_zabezpieczone) ? vc.dowody_zabezpieczone : [];
    const pisma_w_drodze = Array.isArray(vc.pisma_w_drodze) ? vc.pisma_w_drodze : [];
    const rekom = vc.rekomendacja_akt || '';
    const hasData = k_compl.length || braki.length || dowody.length || pisma_w_drodze.length || rekom;

    if(!hasData){
      target.innerHTML = `<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)">
        <div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Karta kontrolna nie została jeszcze wygenerowana</div>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3);margin-bottom:14px">Uruchom <strong>Danaco Gate · Custos qualitatis — Karta kontrolna</strong> przyciskiem powyżej. Claude zwróci 5 sekcji: <em>Kompletność · Braki · Dowody zabezpieczone · Pisma w drodze · Rekomendacja akt</em>.</div>
        <button class="btn gold" onclick="openProtokolExport&&openProtokolExport('agent-1-karta')">Uruchom Danaco Gate → Karta</button>
      </div>`;
      // Pokaż legacy gdy brak danych z vault (żeby user widział przykład)
      const legacy = sec.querySelector('.kk');
      if(legacy) legacy.style.display = '';
      return;
    }

    // Mamy dane → ukryj legacy
    const legacy = sec.querySelector('.kk');
    if(legacy) legacy.style.display = 'none';

    let html = '';

    // 1) KARTA_KOMPLETNOSC — checklista 11 elementów
    if(k_compl.length){
      const rows = k_compl.map(item => {
        const [klucz, val] = Array.isArray(item) ? item : [item.element || item.k || '?', item.status || item.v || ''];
        const ok = /^(✓|TAK|YES|OK|PASS|tak|gotowe)/i.test(String(val));
        const ic = ok ? '✓' : '○';
        return `<tr><td style="padding:7px 10px;width:60px;text-align:center;font-size:var(--dn-fs-lg);color:${ok?'var(--green)':'var(--amber)'}">${ic}</td><td style="padding:7px 10px;font-weight:500">${esc(klucz)}</td><td style="padding:7px 10px;color:var(--text-3)">${esc(val)}</td></tr>`;
      }).join('');
      html += `<div class="crm-card"><div class="crm-card-h"><h3>1. Kompletność teczki <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">${k_compl.length} elementów</span></h3></div>
        <table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base) system-ui"><tbody>${rows}</tbody></table></div>`;
    }

    // 2) BRAKI_AKT
    if(braki.length){
      html += `<div class="crm-card"><div class="crm-card-h"><h3>2. Braki w aktach <span style="font-size:var(--dn-fs-xs);color:var(--red);font-weight:600;margin-left:8px">${braki.length} pozycji</span></h3></div>
        <ul style="padding:0 16px 0 36px;line-height:1.8;font:400 var(--dn-fs-base) system-ui;color:var(--text-2)">${braki.map(b => `<li style="margin-bottom:4px">${esc(typeof b === 'string' ? b : (b.opis || b.brak || JSON.stringify(b)))}</li>`).join('')}</ul></div>`;
    }

    // 3) DOWODY_ZABEZPIECZONE
    if(dowody.length){
      html += `<div class="crm-card"><div class="crm-card-h"><h3>3. Dowody zabezpieczone <span style="font-size:var(--dn-fs-xs);color:var(--green);font-weight:600;margin-left:8px">${dowody.length} dowodów</span></h3></div>
        <ul style="padding:0 16px 0 36px;line-height:1.8;font:400 var(--dn-fs-base) system-ui;color:var(--text-2)">${dowody.map(d => {
          if(typeof d === 'string') return `<li>${esc(d)}</li>`;
          return `<li><strong>${esc(d.id||d.dowod||'?')}</strong> — ${esc(d.opis||d.uwaga||'')} ${d.kluczowy?'<span style="color:var(--gold-dark)">★</span>':''}</li>`;
        }).join('')}</ul></div>`;
    }

    // 4) PISMA_W_DRODZE
    if(pisma_w_drodze.length){
      html += `<div class="crm-card"><div class="crm-card-h"><h3>4. Pisma w drodze <span style="font-size:var(--dn-fs-xs);color:var(--amber);font-weight:600;margin-left:8px">${pisma_w_drodze.length}</span></h3></div>
        <ul style="padding:0 16px 0 36px;line-height:1.8;font:400 var(--dn-fs-base) system-ui;color:var(--text-2)">${pisma_w_drodze.map(p => `<li>${esc(typeof p === 'string' ? p : (p.opis || p.pismo || JSON.stringify(p)))}</li>`).join('')}</ul></div>`;
    }

    // 5) REKOMENDACJA_AKT
    if(rekom){
      html += `<div class="crm-card"><div class="crm-card-h"><h3>5. Rekomendacja akt <span style="font-size:var(--dn-fs-xs);color:var(--gold-dark);font-weight:500;margin-left:8px">Danaco Gate · Custos qualitatis</span></h3></div>
        <div style="padding:16px 18px;background:var(--gold-ghost);border-radius:var(--dn-r-sm);border-left:3px solid var(--gold);font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text)">${esc(rekom).replace(/\n/g,'<br>')}</div></div>`;
    }

    target.innerHTML = html;
  };

  // Hook do switchCaseTab — wywołuj render karty przy wejściu
  (function hookKarta(){
    if(typeof window.switchCaseTab !== 'function'){ setTimeout(hookKarta, 300); return; }
    if(window.switchCaseTab.__crsKartaHooked) return;
    const _orig = window.switchCaseTab;
    window.switchCaseTab = function(tabId){
      const r = _orig.apply(this, arguments);
      try { if(tabId === 'karta') setTimeout(() => window.crmRenderKarta && window.crmRenderKarta(), 100); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:2560'); }
      return r;
    };
    window.switchCaseTab.__crsKartaHooked = true;
  })();

  // crmRenderAnaliza — uproszczone do listy plików (zgodne z #41). Stare wieloagentowe
  // sub-zakładki (Dekonstrukcja/LEX/Klasyczna/.../Audyt) wyłączone — generowały treści
  // demo bez powiązania z plikami DOCX. Teraz tylko prosta lista wersji + inline preview.
  window.crmRenderAnaliza = function(){
    if(typeof window.crmRenderArtefactList === 'function') window.crmRenderArtefactList('analiza');
  };
  // Memorandum — analogicznie (kategoria 'dossier' w SECTION_ARTEFAKTY_MAP)
  window.crmRenderMemorandum = function(){
    if(typeof window.crmRenderArtefactList === 'function') window.crmRenderArtefactList('memorandum');
  };
  // Pisma procesowe — analogicznie (kategoria 'pismo')
  window.crmRenderPismaSprawy = function(){
    if(typeof window.crmRenderArtefactList === 'function') window.crmRenderArtefactList('pisma-sprawy');
  };

  // ───────────────────────────────────────────────────────────────
  // Pasek akcji per agent (sub-zakładka Analizy):
  //   - Nagłówek "Szablon NN · Nazwa agenta"
  //   - Krótki opis misji agenta z silnika
  //   - 3 przyciski: Uruchom Claude · Wgraj DOCX · Lista artefaktów
  //   - Kontener listy artefaktów (renderowany przez __ladujArtefaktyDlaSubTabu)
  // Zwraca HTML zsekwencjonowany przed właściwym strukturyzowanym renderem.
  // ───────────────────────────────────────────────────────────────
  function __subTabHeader(opts){
    const {szablon, agentKey, tytul, lac, misja} = opts;
    return `
      <div class="crm-card" style="margin-bottom:14px;border-left:3px solid var(--gold,#aa8748);background:rgba(170,135,72,0.04)">
        <div class="crm-card-h" style="padding-bottom:8px">
          <div style="flex:1;min-width:0">
            <div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1.5px;text-transform:uppercase;color:var(--gold-dark,#8a6820);margin-bottom:2px">Szablon ${esc(szablon)} · ${esc(agentKey)}</div>
            <h3 style="margin:0;font:600 var(--dn-fs-lg) var(--ff-s,'Cormorant Garamond',Georgia,serif);color:var(--text)">${esc(tytul)}${lac?' <span style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);font-style:italic">'+esc(lac)+'</span>':''}</h3>
          </div>
        </div>
        ${misja ? '<div style="padding:0 18px 8px;font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">'+esc(misja)+'</div>' : ''}
        <div style="padding:0 18px 14px;display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn gold sm" onclick="openProtokolExport('${esc(agentKey)}')" title="Wygeneruj prompt do Claude.ai z pełnym kontekstem sprawy + protokół silnika danaco-core-crs">Uruchom ${esc(agentKey)}</button>
          <button class="btn ghost sm" onclick="window.__crsWklejWynik('analiza','${esc(agentKey)}')" title="Wklej odpowiedź Claude Desktop — backend wyciągnie sekcje i zaimportuje do tej sprawy">Wklej wynik</button>
          <button class="btn ghost sm" onclick="document.querySelector('#analiza-artefakty-${esc(agentKey)}')?.scrollIntoView({behavior:'smooth',block:'start'})" title="Skocz do listy zapisanych artefaktów tego agenta">Lista artefaktów</button>
        </div>
        <div id="analiza-artefakty-${esc(agentKey)}" class="analiza-sub-artefakty" data-agent-key="${esc(agentKey)}"></div>
      </div>
    `;
  }

  // Ładuje listę artefaktów wybranego agenta i wstawia jako mini-lista pod paskiem akcji.
  async function __ladujArtefaktyDlaSubTabu(c, vc){
    const cont = document.querySelector('.analiza-sub-artefakty');
    if(!cont) return;
    const agentKey = cont.dataset.agentKey;
    if(!agentKey) return;
    cont.innerHTML = '<div style="padding:0 18px 14px;font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">Ładowanie artefaktów…</div>';
    const all = await apiListArtefakty(c.id);
    const filtered = all.filter(a => a.agent === agentKey);
    if(!filtered.length){
      cont.innerHTML = `<div style="padding:0 18px 14px;font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">Brak zapisanych artefaktów dla <code>${esc(agentKey)}</code>. Uruchom Claude albo wgraj DOCX/MD.</div>`;
      return;
    }
    cont.innerHTML = `
      <div style="padding:0 18px 14px">
        <div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--gold-dark,#8a6820);margin-bottom:6px">${filtered.length} artefakt${filtered.length===1?'':'y'} · DOCX z podglądem</div>
        ${filtered.map(a => __renderMiniArtRow(c.id, a)).join('')}
      </div>
    `;
  }

  // Mini-wiersz artefaktu w pasku sub-zakładki (skrócona wersja renderArtRow).
  function __renderMiniArtRow(caseId, a){
    const data = (a.data_utworzenia || '').replace('T',' ').slice(0,16);
    const sekcjeBadge = (a.sekcje_klucze || []).slice(0,4).map(s=>'<span class="crs-art-sek">'+esc(s)+'</span>').join('');
    return `
      <div class="crs-art-row" style="padding:8px 10px;margin:4px 0;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-xs);display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <span class="crs-art-ver" style="font:700 var(--dn-fs-xs) JetBrains Mono,monospace;color:var(--gold-dark,#8a6820);min-width:32px">v${a.wersja}</span>
        <span style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--text-3);min-width:120px">${esc(data)}</span>
        <span style="flex:1;min-width:140px;font:400 var(--dn-fs-sm) system-ui">${esc(a.title || a.preset_label || '—')}</span>
        <span style="display:flex;gap:3px;flex-wrap:wrap;font:400 var(--dn-fs-xs) JetBrains Mono,monospace">${sekcjeBadge}</span>
        <span style="display:flex;gap:4px">
          ${a.plik_md ? '<button class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs)" onclick="window.__crsPreviewArtMd(\''+esc(caseId)+'\',\''+esc(a.plik_md)+'\',\''+esc(a.title||a.preset_label||'')+'\')" title="Podgląd treści MD"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button>' : ''}
          ${a.plik_docx ? '<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="'+artefakt_file_url(caseId, a.plik_docx)+'" target="_blank" title="Pobierz DOCX">DOCX</a>' : ''}
          ${a.plik_pdf ? '<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="'+artefakt_file_url(caseId, a.plik_pdf)+'" target="_blank" title="Pobierz gotowy PDF">PDF</a>'
            : (a.plik_docx ? '<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="'+artefakt_pdf_url(caseId, a.plik_docx)+'" target="_blank" title="DOCX → PDF (LibreOffice)">Konw. PDF</a>' : '')}
          ${a.plik_md ? '<a class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs);text-decoration:none" href="'+artefakt_file_url(caseId, a.plik_md)+'" download title="Pobierz MD">MD</a>' : ''}
          <button class="btn ghost sm" style="padding:3px 8px;font-size:var(--dn-fs-xs)" onclick="window.__crsDeleteArt('${esc(caseId)}','${esc(a.plik_md||a.plik_docx||a.plik_json||a.plik_pdf||'')}','analiza','${esc(a.typ||'')}','${esc(String(a.wersja!=null?a.wersja:''))}')" title="Usuń"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
        </span>
      </div>
    `;
  }
  // Globalne helpery — używane przez onclick w mini-wierszach (lookup z dowolnego kontekstu)
  window.__crsPreviewArtMd = async function(caseId, plikRel, title){
    try {
      const r = await fetch(artefakt_file_url(caseId, plikRel), {cache:'no-store'});
      if(!r.ok){ toast('Nie można pobrać MD','warn'); return; }
      const md = await r.text();
      previewArtefaktMd(caseId, {plik_md:plikRel, title:title, _md:md});
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };
  window.__crsDeleteArt = async function(caseId, plikRel, sectionId, artTyp, artWersja){
    if(!plikRel) return;
    if(!confirm('Usunąć ten artefakt? Operacja nieodwracalna.')) return;
    const ok = await apiDeleteArtefakt(caseId, plikRel, artTyp, artWersja);
    if(ok){
      toast('Artefakt usunięty','ok');
      if(window.crmRenderArtefactList) window.crmRenderArtefactList(sectionId);
      if(sectionId==='analiza' && window.crmRenderAnaliza) window.crmRenderAnaliza();
      else if(sectionId==='mapa' && window.crmRenderMapa) window.crmRenderMapa();
      else if(sectionId==='karta' && window.crmRenderKarta) window.crmRenderKarta();
      refreshArtCount(sectionId);
    } else {
      toast('Błąd usuwania artefaktu','warn');
    }
  };

  function renderAnalizaKlasyczna(vc, c){
    const kotw = Array.isArray(vc.subsumpcja_kotwice) ? vc.subsumpcja_kotwice : [];
    const pvp = vc.warianty_pvp || {};
    const kandydaci = Array.isArray(vc.kandydaci_armaty) ? vc.kandydaci_armaty : [];
    const mdFallback = (vc.analiza_sekcje_md && (vc.analiza_sekcje_md.SUBSUMPCJA_KOTWICE || vc.analiza_sekcje_md.WARIANT_A || vc.analiza_sekcje_md.WARIANT_B || vc.analiza_sekcje_md.WARIANT_C || vc.analiza_sekcje_md.KANDYDACI_ARMATY)) || null;
    const hasData = kotw.length || (pvp.A && pvp.A.opis) || (pvp.B && pvp.B.opis) || (pvp.C && pvp.C.opis) || kandydaci.length || mdFallback;

    const header = __subTabHeader({
      szablon: '05', agentKey: 'agent-4-subsumpcja-klasyczna',
      tytul: 'Subsumpcja klasyczna · raport PVP A/B/C',
      lac: 'Subsumptor evidens',
      misja: 'Subsumpcja prima facie — każda teza w 5-elementowej kotwicy (norma · próg uznania · fakt · dowód · skutek). Warianty PVP A (max upside) / B (kompromis) / C (defensywny) z prawdopodobieństwami. Kandydaci na armatę główną dla Danaco Orchestrator.',
    });

    if(!hasData){
      return header + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Analiza klasyczna nie została wygenerowana</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Ratio · Subsumptor evidens (Subsumpcja klasyczna)</strong> przyciskiem powyżej. Claude zwróci 5-elementowe kotwice, warianty PVP A/B/C oraz kandydatów na armatę główną.</div></div>';
    }

    let out = header + '';
    if(mdFallback){
      const sekcjeMap = vc.analiza_sekcje_md || {};
      ['SUBSUMPCJA_KOTWICE','WARIANT_A','WARIANT_B','WARIANT_C','KANDYDACI_ARMATY'].forEach(k=>{
        if(sekcjeMap[k]) out += '<div class="crm-card"><div class="crm-card-h"><h3>'+esc(k.replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(sekcjeMap[k])+'</div></div>';
      });
      return out;
    }

    if(kotw.length){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Kotwice 5-elementowe <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+kotw.length+' kotwic</span></h3></div>';
      out += kotw.map((k,i)=>{
        const kt = (typeof k==='object' && k.kotwica_5el) ? k.kotwica_5el : (typeof k==='object'?k:{});
        const tytul = (typeof k==='object' && k.tytul) ? k.tytul : ('Kotwica K-'+String(i+1).padStart(2,'0'));
        return '<div style="padding:12px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) var(--ff-m);color:var(--gold-dark,#8a6820);margin-bottom:6px">'+esc(tytul)+'</div>'+
          ['norma','prog_uznania','fakt','dowod','skutek'].map(el=>{
            const v = kt[el];
            if(!v) return '';
            return '<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin:3px 0;padding-left:14px;border-left:2px solid var(--border-subtle)"><strong style="color:var(--gold-dark,#8a6820);font-size:var(--dn-fs-xs);letter-spacing:1px;text-transform:uppercase">'+el.replace('_',' ')+':</strong> '+esc(v)+'</div>';
          }).join('')+
        '</div>';
      }).join('');
      out += '</div>';
    }

    if((pvp.A && pvp.A.opis) || (pvp.B && pvp.B.opis) || (pvp.C && pvp.C.opis)){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Warianty PVP A · B · C</h3></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px">';
      ['A','B','C'].forEach(v=>{
        const w = pvp[v] || {};
        if(!w.opis) return;
        out += '<div style="padding:14px;background:var(--surface);border-radius:var(--dn-r-sm);border-left:3px solid '+(v==='A'?'var(--gold,#aa8748)':'var(--border-subtle)')+'">'+
          '<div style="font:700 var(--dn-fs-lg) var(--ff-s);color:'+(v==='A'?'var(--gold-dark,#8a6820)':'var(--text-2)')+';margin-bottom:6px">Wariant '+v+(v==='A'?' ★ ARMATA':'')+'</div>'+
          '<div style="font:400 var(--dn-fs-base)/1.5 system-ui;margin-bottom:8px">'+esc(w.opis)+'</div>'+
          (w.sila?'<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin:3px 0"><strong>Siła:</strong> '+esc(w.sila)+'</div>':'')+
          (w.ryzyko?'<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--red,#a04040);margin:3px 0"><strong>Ryzyko:</strong> '+esc(w.ryzyko)+'</div>':'')+
        '</div>';
      });
      out += '</div></div>';
    }

    if(kandydaci.length){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Kandydaci na armatę główną <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+kandydaci.length+'</span></h3></div>';
      out += kandydaci.map((k,i)=>{
        const tytul = typeof k==='string'?k:(k.tytul||k.nazwa||'Kandydat '+(i+1));
        const ocena = (typeof k==='object' && (k.ocena||k.sila)) ? ' <span class="tag tag-active">'+esc(k.ocena||k.sila)+'</span>' : '';
        const uzasad = (typeof k==='object' && (k.uzasadnienie||k.opis)) ? '<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:4px">'+esc(k.uzasadnienie||k.opis)+'</div>' : '';
        return '<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div class="row between"><div style="font:600 var(--dn-fs-base) system-ui">'+esc(tytul)+'</div>'+ocena+'</div>'+uzasad+'</div>';
      }).join('');
      out += '</div>';
    }

    return out;
  }

  function renderAnalizaKreatywna(vc, c){
    const kr = vc.subsumpcja_kreatywna || {};
    const DIMS = [
      {k:'analogia',                 l:'Analogia legis / analogia iuris', d:'wnioskowanie z podobieństwa'},
      {k:'redukcja_ad_absurdum',     l:'Reductio ad absurdum',            d:'wykazanie sprzeczności w stanowisku przeciwnym'},
      {k:'argumentum_a_fortiori',    l:'Argumentum a fortiori',           d:'tym bardziej / tym mniej'},
      {k:'argumentum_a_contrario',   l:'Argumentum a contrario',          d:'wnioskowanie z przeciwieństwa'},
      {k:'wykladnia_celowosciowa',   l:'Wykładnia celowościowa',          d:'cel normy ponad jej literą'},
      {k:'wykladnia_systemowa',      l:'Wykładnia systemowa',             d:'pozycja normy w systemie prawa'},
    ];
    const total = DIMS.reduce((s,d)=>s+((Array.isArray(kr[d.k])?kr[d.k].length:0)),0);
    const md = vc.analiza_sekcje_md || {};
    const mdFallback = md.LEX_SPECIALIS_UKRYTA || md.KLAUZULE_GENERALNE || md.SYNTEZA_MIEDZYGALEZIOWA || md.WYKLADNIA_KONSTYTUCYJNA || md.ARGUMENT_Z_ZASAD;

    const header = __subTabHeader({
      szablon: '06', agentKey: 'agent-5-subsumpcja-kreatywna',
      tytul: 'Subsumpcja kreatywna · argumentacja nieoczywista',
      lac: 'Subsumptor inveniens',
      misja: 'Argumentacja NIEOCZYWISTA w 6 wymiarach wykładni. ≥12 propozycji (rygor liberalny/rygor) lub ≥20 (rygor sciezka_sn) — lex specialis ukryta, klauzule generalne, synteza międzygałęziowa, wykładnia konstytucyjna/konwencyjna, argument z zasad.',
    });

    if(!total && !mdFallback){
      return header + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Analiza kreatywna nie została wygenerowana</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Flow · Subsumptor inveniens (Subsumpcja kreatywna)</strong> przyciskiem powyżej.</div></div>';
    }

    if(mdFallback){
      let out = header;
      ['LEX_SPECIALIS_UKRYTA','KLAUZULE_GENERALNE','SYNTEZA_MIEDZYGALEZIOWA','WYKLADNIA_KONSTYTUCYJNA','WYKLADNIA_KONWENCYJNA','ARGUMENT_Z_ZASAD'].forEach(k=>{
        if(md[k]) out += '<div class="crm-card"><div class="crm-card-h"><h3>'+esc(k.replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
      });
      return out;
    }

    return header + '<div class="row" style="gap:10px;margin-bottom:14px"><span style="margin-left:auto;color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">Razem '+total+' argumentów w 6 wymiarach</span></div>'+
      '<div class="kpi-row" style="margin-bottom:14px;grid-template-columns:repeat(3,1fr)">'+
        DIMS.map(D=>{
          const arr = Array.isArray(kr[D.k]) ? kr[D.k] : [];
          const cls = arr.length>=3?'green':arr.length>=1?'amber':'red';
          return '<div class="kpi" style="padding:10px"><div class="kpi-label" style="font-size:var(--dn-fs-xs)">'+esc(D.l)+'</div><div class="kpi-value" style="font-size:var(--dn-fs-2xl)">'+arr.length+'</div><div class="kpi-sub '+cls+'" style="font-size:var(--dn-fs-xs)">'+esc(D.d)+'</div></div>';
        }).join('')+
      '</div>'+
      DIMS.map(D=>{
        const arr = Array.isArray(kr[D.k]) ? kr[D.k] : [];
        if(!arr.length) return '';
        return '<div class="crm-card" style="margin:10px 0"><div class="crm-card-h"><h3>'+esc(D.l)+' <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+arr.length+' argumentów</span></h3></div>'+
          arr.map(a=>{
            const tresc = typeof a==='string'?a:(a.argument||a.opis||a.teza||JSON.stringify(a));
            const sila = (typeof a==='object'&&a.sila) ? ' <span class="tag tag-active">siła '+esc(a.sila)+'</span>' : '';
            return '<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle);font:400 var(--dn-fs-base)/1.6 system-ui">'+esc(tresc)+sila+'</div>';
          }).join('')+
        '</div>';
      }).join('');
  }

  function renderAnalizaContra(vc, c){
    const co = vc.kontrargumenty || {};
    const DIMS = [
      {k:'atak_normatywny',   l:'Atak normatywny',   d:'kwestionowanie podstawy prawnej'},
      {k:'atak_dowodowy',     l:'Atak dowodowy',     d:'kwestionowanie wartości dowodowej'},
      {k:'atak_proceduralny', l:'Atak proceduralny', d:'błędy proceduralne, terminy, kompetencje'},
      {k:'atak_aksjologiczny',l:'Atak aksjologiczny',d:'kontrwartości, zasady ogólne'},
      {k:'atak_chronologiczny',l:'Atak chronologiczny',d:'sprzeczności w osi czasu'},
      {k:'atak_kompetencyjny',l:'Atak kompetencyjny',d:'właściwość sądu/organu'},
    ];
    const total = DIMS.reduce((s,d)=>s+((Array.isArray(co[d.k])?co[d.k].length:0)),0);
    const md = vc.analiza_sekcje_md || {};
    const mdFallback = md.ATAK_NA_FAKTY || md.ATAK_NA_DOWODY || md.ATAK_NA_NORME || md.PLAN_OBRONY;

    const header = __subTabHeader({
      szablon: '07', agentKey: 'agent-6-contra',
      tytul: 'Macierz kontrargumentów · czerwony zespół',
      lac: 'Advocatus diaboli',
      misja: 'Wciel się w stronę przeciwną. Wygeneruj WSZYSTKIE ataki, które ona wyśle (na fakty, dowody, normę, wykładnię, procedurę) + plan obrony per atak (1-3 zdania + sygnatura SN). ≥3 ataki / wymiar = ≥15 łącznie.',
    });

    if(!total && !mdFallback){
      return header + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Macierz kontrargumentów nie została wygenerowana</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Contra · Advocatus diaboli</strong> — gotowy plan obrony przed atakami strony przeciwnej.</div></div>';
    }

    if(mdFallback){
      let out = header;
      ['ATAK_NA_FAKTY','ATAK_NA_DOWODY','ATAK_NA_NORME','ATAK_NA_WYKLADNIE','ATAK_PROCEDURALNY','PLAN_OBRONY'].forEach(k=>{
        if(md[k]) out += '<div class="crm-card" style="border-left:3px solid var(--red,#a04040)"><div class="crm-card-h"><h3>'+esc(k.replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
      });
      return out;
    }

    return header + '<div class="row" style="gap:10px;margin-bottom:14px"><span style="margin-left:auto;color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">Razem '+total+' ataków w 6 wymiarach</span></div>'+
      DIMS.map(D=>{
        const arr = Array.isArray(co[D.k]) ? co[D.k] : [];
        if(!arr.length) return '';
        return '<div class="crm-card" style="margin:10px 0;border-left:3px solid var(--red,#a04040)"><div class="crm-card-h"><h3>'+esc(D.l)+' <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+arr.length+' ataków · '+esc(D.d)+'</span></h3></div>'+
          arr.map(a=>{
            const atak = typeof a==='string'?a:(a.atak||a.argument||a.opis||JSON.stringify(a));
            const mitygacja = (typeof a==='object'&&(a.mitygacja||a.odpowiedz)) ? a.mitygacja||a.odpowiedz : null;
            const sila = (typeof a==='object'&&a.sila) ? ' <span class="tag tag-urgent">siła '+esc(a.sila)+'</span>' : '';
            return '<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)">'+
              '<div style="font:500 var(--dn-fs-base)/1.6 system-ui;color:var(--text)">'+esc(atak)+sila+'</div>'+
              (mitygacja ? '<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--green,#4a7a60);margin-top:6px;padding-left:14px;border-left:2px solid var(--green,#4a7a60)"><strong>Mitygacja:</strong> '+esc(mitygacja)+'</div>' : '')+
            '</div>';
          }).join('')+
        '</div>';
      }).join('');
  }

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Agent-2 Dekonstrukcja (szablon 03)
  // ═════════════════════════════════════════════════════════════
  function renderAnalizaDekonstrukcja(vc, c){
    const dek = vc.dekonstrukcja || {};
    const DIMS = [
      {k:'sprzecznosci_inter_dicta', l:'Sprzeczności inter dicta', d:'pismo samo ze sobą sprzeczne'},
      {k:'roznice_wersji',            l:'Różnice wersji',           d:'zmiana stanowiska przeciwnika w czasie'},
      {k:'przemilczenia',             l:'Przemilczenia',            d:'co przeciwnik pomija'},
      {k:'wytrychy_proceduralne',     l:'Wytrychy proceduralne',    d:'manipulacje formalne'},
      {k:'bledy_sadu',                l:'Błędy sądu I instancji',   d:'wadliwa ocena materiału'},
      {k:'nieadekwatnosc_dowodow',    l:'Nieadekwatność dowodów',   d:'dowód nie potwierdza tezy'},
    ];
    const total = DIMS.reduce((s,d)=>s+((Array.isArray(dek[d.k])?dek[d.k].length:0)),0);
    const md = vc.analiza_sekcje_md || {};
    const mdFallback = md.SPRZECZNOSCI_INTER_DICTA || md.PRZEMILCZENIA || md.BLEDY_SADU || md.WYTRYCHY_PROCEDURALNE;

    const header = __subTabHeader({
      szablon: '03', agentKey: 'agent-2-dekonstrukcja',
      tytul: 'Raport dekonstrukcyjny · 6 wymiarów',
      lac: 'Advocatus dissecans',
      misja: 'Hermeneutyczna dekonstrukcja narracji strony przeciwnej w 6 wymiarach. ≥3 znaleziska / wymiar = ≥18 łącznie. Każde znalezisko z pinpointem D-XX + podstawą prawną kontry.',
    });

    if(!total && !mdFallback){
      return header + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Raport dekonstrukcyjny nie został wygenerowany</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Diagnostic · Advocatus dissecans (Dekonstrukcja)</strong> przyciskiem powyżej. Claude przejdzie pisma przeciwnika WIERSZ PO WIERSZU.</div></div>';
    }

    if(mdFallback){
      let out = header;
      ['SPRZECZNOSCI_INTER_DICTA','ROZNICE_WERSJI','PRZEMILCZENIA','WYTRYCHY_PROCEDURALNE','BLEDY_SADU','NIEADEKWATNOSC_DOWODOW'].forEach(k=>{
        if(md[k]) out += '<div class="crm-card" style="border-left:3px solid var(--gold,#aa8748)"><div class="crm-card-h"><h3>'+esc(k.replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
      });
      return out;
    }

    return header + '<div class="row" style="gap:10px;margin-bottom:14px"><span style="margin-left:auto;color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">Razem '+total+' znalezisk w 6 wymiarach (próg ≥18)</span></div>' +
      DIMS.map(D=>{
        const arr = Array.isArray(dek[D.k]) ? dek[D.k] : [];
        if(!arr.length) return '';
        return '<div class="crm-card" style="margin:10px 0;border-left:3px solid var(--gold,#aa8748)"><div class="crm-card-h"><h3>'+esc(D.l)+' <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+arr.length+' znalezisk · '+esc(D.d)+'</span></h3></div>'+
          arr.map(a=>{
            const tresc = typeof a==='string'?a:(a.opis||a.znalezisko||a.tresc||JSON.stringify(a));
            const pin = (typeof a==='object' && (a.pinpoint||a.dowod)) ? ' <span style="color:var(--gold-dark,#8a6820);font-family:JetBrains Mono,monospace;font-size:var(--dn-fs-xs)">'+esc(a.pinpoint||a.dowod)+'</span>' : '';
            return '<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle);font:400 var(--dn-fs-base)/1.6 system-ui">'+esc(tresc)+pin+'</div>';
          }).join('')+
        '</div>';
      }).join('');
  }

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Agent-3 LEX (szablon 04)
  // ═════════════════════════════════════════════════════════════
  function renderAnalizaLex(vc, c){
    const przep = Array.isArray(vc.przepisy_bazowe) ? vc.przepisy_bazowe : [];
    const orz = Array.isArray(vc.orzecznictwo) ? vc.orzecznictwo : [];
    const linie = Array.isArray(vc.linie_orzecznicze) ? vc.linie_orzecznicze : [];
    const kom = Array.isArray(vc.komentarze_lex) ? vc.komentarze_lex : [];
    const trace = Array.isArray(vc.lex_trace) ? vc.lex_trace : [];
    const md = vc.analiza_sekcje_md || {};
    const mdFallback = md.PRZEPISY_BAZOWE || md.ORZECZNICTWO || md.LINIE_ORZECZNICZE || md.KOMENTARZE || md.LEX_TRACE;
    const hasData = przep.length || orz.length || linie.length || kom.length || trace.length || mdFallback;

    const header = __subTabHeader({
      szablon: '04', agentKey: 'agent-3-lex',
      tytul: 'Dokument operacyjny LEX · z LEX_TRACE',
      lac: 'Inquisitor iuris',
      misja: 'Wieloaspektowe skanowanie bazy LEX z WYMUSZONYMI progami liczbowymi wywołań nawigatora (pokaz_artykul / wzmocnij / znajdz_linie_orzecznicze / pokaz_komentarz) per rygor pisma. LEX_TRACE waliduje Gate 3.',
    });

    if(!hasData){
      return header + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Dokument LEX nie został wygenerowany</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Lex · Inquisitor iuris (Nawigator LEX)</strong> — wyszuka relewantne przepisy, orzeczenia SN/SA, linie orzecznicze i komentarze doktrynalne.</div></div>';
    }

    if(mdFallback){
      let out = header;
      ['PRZEPISY_BAZOWE','ORZECZNICTWO','LINIE_ORZECZNICZE','KOMENTARZE','LEX_TRACE'].forEach(k=>{
        if(md[k]) out += '<div class="crm-card"><div class="crm-card-h"><h3>'+esc(k.replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
      });
      return out;
    }

    let out = header;
    if(przep.length){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Przepisy bazowe <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+przep.length+'</span></h3></div>'+
        przep.map(p=>`<div style="padding:10px 14px;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) JetBrains Mono,monospace;color:var(--gold-dark,#8a6820)">${esc(typeof p==='string'?p:(p.artykul||''))}</div>${p.brzmienie?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin-top:4px;color:var(--text-2);white-space:pre-wrap">'+esc(p.brzmienie)+'</div>':''}${p.funkcja?'<div style="font:400 var(--dn-fs-xs) system-ui;margin-top:3px;color:var(--text-3);font-style:italic">→ '+esc(p.funkcja)+'</div>':''}</div>`).join('')+
      '</div>';
    }
    if(orz.length){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Orzecznictwo <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+orz.length+'</span></h3></div>'+
        orz.map(o=>`<div style="padding:10px 14px;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) JetBrains Mono,monospace;color:var(--gold-dark,#8a6820)">${esc(o.sygnatura||'')}${o.sad?' · '+esc(o.sad):''}${o.data?' · '+esc(o.data):''}</div>${o.teza?'<div style="font:400 var(--dn-fs-base)/1.5 system-ui;margin-top:4px;color:var(--text-2)">'+esc(o.teza)+'</div>':''}</div>`).join('')+
      '</div>';
    }
    if(linie.length){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Linie orzecznicze <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+linie.length+'</span></h3></div>'+
        linie.map(l=>`<div style="padding:10px 14px;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) system-ui">${esc(l.nazwa||'—')}</div>${l.sygnatura_zalozycielska?'<div style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--gold-dark,#8a6820);margin-top:3px">założycielska: '+esc(l.sygnatura_zalozycielska)+'</div>':''}${l.podtrzymujace?'<div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">podtrzymujące: '+esc(l.podtrzymujace)+'</div>':''}</div>`).join('')+
      '</div>';
    }
    if(kom.length){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Komentarze doktrynalne <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+kom.length+'</span></h3></div>'+
        kom.map(k=>`<div style="padding:10px 14px;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) system-ui">${esc(k.tytul||'—')}</div>${k.autor?'<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:3px">'+esc(k.autor)+(k.zrodlo?' · '+esc(k.zrodlo):'')+'</div>':''}${k.fragment?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin-top:4px;color:var(--text-2);font-style:italic">"'+esc(k.fragment)+'"</div>':''}</div>`).join('')+
      '</div>';
    }
    if(trace.length){
      out += '<div class="crm-card" style="border-left:3px solid var(--gold,#aa8748)"><div class="crm-card-h"><h3>LEX_TRACE — log wywołań nawigatora <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">'+trace.length+' wywołań · Bramka 3 · Prawo (LEX)</span></h3></div>'+
        '<div style="padding:14px 18px;font:400 var(--dn-fs-xs)/1.6 JetBrains Mono,monospace;color:var(--text-3);white-space:pre-wrap;max-height:300px;overflow:auto">' + esc(trace.map(t=>typeof t==='string'?t:JSON.stringify(t)).join('\n')) + '</div>' +
      '</div>';
    }
    return out;
  }

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Agent-7 Brief (szablon 08) ★ punkt kontrolny operatora
  // ═════════════════════════════════════════════════════════════
  function renderAnalizaBrief(vc, c){
    const brief = vc.brief_pisma || {};
    const ELEMENTS = [
      {k:'tytul',          l:'1. Tytuł pisma'},
      {k:'petitum',        l:'2. Petitum (1-3 zdania)'},
      {k:'zarzuty',        l:'3. Zarzuty (numerowane, art. N § M Akt)'},
      {k:'podstawy',       l:'4. Podstawy prawne'},
      {k:'stan_faktyczny', l:'5. Stan faktyczny (z pinpointami D-XX)'},
      {k:'argumentacja',   l:'6. Mosty argumentacyjne TEZA→NORMA→AUTORYTET→SKUTEK'},
      {k:'dowody',         l:'7. Dowody (D-XX)'},
      {k:'wnioski',        l:'8. Wnioski dowodowe'},
      {k:'zalaczniki',     l:'9. Załączniki'},
      {k:'koszty',         l:'10. Koszty (UKSC, taksy)'},
      {k:'ryzyko',         l:'11. Ryzyka procesowe'},
    ];
    const md = vc.analiza_sekcje_md || {};
    const mdFallback = md.BRIEF_PETITUM || md.BRIEF_ZARZUTY || md.BRIEF_DOWODY;
    const wypelnione = ELEMENTS.filter(e => brief[e.k]).length;
    const hasData = wypelnione > 0 || mdFallback;

    const header = __subTabHeader({
      szablon: '08', agentKey: 'agent-7-brief',
      tytul: 'Brief pisma · 11 elementów ★ PUNKT KONTROLNY OPERATORA',
      lac: 'Redactor brevis',
      misja: 'Zwięzły brief w 11 elementach do AKCEPTACJI przed pisaniem pełnego pisma (Danaco Styl · Redactor plenus). Tańszy do iteracji. PETITUM 1-3 zdania, zarzuty z formatem `art. N § M Akt`, mosty argumentacyjne, D-XX. Bez akceptacji briefu Danaco Styl BLOKADA.',
    });

    if(!hasData){
      return header + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Brief pisma nie został wygenerowany</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Studio · Redactor brevis (Brief)</strong> — szkielet pisma w 11 elementach do akceptacji.</div></div>';
    }

    if(mdFallback){
      let out = header;
      ['BRIEF_TYTUL','BRIEF_PETITUM','BRIEF_ZARZUTY','BRIEF_PODSTAWY','BRIEF_STAN_FAKTYCZNY','BRIEF_ARGUMENTACJA','BRIEF_DOWODY','BRIEF_WNIOSKI','BRIEF_ZALACZNIKI','BRIEF_KOSZTY','BRIEF_RYZYKO'].forEach(k=>{
        if(md[k]) out += '<div class="crm-card"><div class="crm-card-h"><h3>'+esc(k.replace('BRIEF_','').replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
      });
      return out;
    }

    const statusPill = brief._status === 'accepted'
      ? '<span class="tag tag-active">✓ ZAAKCEPTOWANY</span>'
      : '<span class="tag tag-urgent">DO AKCEPTACJI ('+wypelnione+'/11)</span>';

    let out = header +
      '<div class="row" style="gap:10px;margin-bottom:14px;align-items:center">'+statusPill+
        (brief._status !== 'accepted' && wypelnione === 11 ? '<button class="btn gold sm" onclick="window.crmAkceptujBrief&&window.crmAkceptujBrief()" style="margin-left:auto">✓ Zaakceptuj brief — odblokuj Danaco Styl</button>' : '')+
      '</div>';

    out += '<div class="crm-card">' + ELEMENTS.map(e=>{
      const v = brief[e.k];
      return '<div style="padding:12px 18px;border-bottom:1px solid var(--border-subtle)"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;color:var(--gold-dark,#8a6820);margin-bottom:4px">'+esc(e.l)+'</div>'+
        (v ? '<div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text);white-space:pre-wrap">'+esc(v)+'</div>' : '<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-4);font-style:italic">— niewypełnione</div>') +
      '</div>';
    }).join('') + '</div>';
    return out;
  }

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Agent-8 Redaktor (szablon 09) — pełne pismo procesowe
  // ═════════════════════════════════════════════════════════════
  function renderAnalizaRedaktor(vc, c){
    // Pisma w drodze - bierzemy ostatnie pismo z vault.cases[].pisma z _source=agent-8 lub status=draft_claude
    const pisma = Array.isArray(vc.pisma) ? vc.pisma : [];
    const drafty = pisma.filter(p => /draft|claude|agent-8/i.test(p.status||p.zrodlo||'')).slice().sort((a,b)=> (b.data||'').localeCompare(a.data||''));
    const md = vc.analiza_sekcje_md || {};
    const mdFallback = md.PISMO_KOMPARYCJA || md.PISMO_PETITUM || md.PISMO_UZASADNIENIE || md.PISMO_ZARZUTY;

    const header = __subTabHeader({
      szablon: '09', agentKey: 'agent-8-redaktor',
      tytul: 'Pełne pismo procesowe · szablon A–J',
      lac: 'Redactor plenus',
      misja: 'Pełne pismo procesowe w szablonie A-J z językiem SN. WARUNEK URUCHOMIENIA: brief Danaco Studio (Redactor brevis) zatwierdzony przez operatora. DanacoStyl waliduje hedging / mosty / gęstość formuł / skalę siły wg progów rygoru.',
    });

    if(!drafty.length && !mdFallback){
      return header + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Pełne pismo nie zostało wygenerowane</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Styl · Redactor plenus (Redaktor)</strong> — wymaga zatwierdzonego briefu Danaco Studio (Redactor brevis). Po wygenerowaniu pismo trafi tu jako gotowy draft.</div></div>';
    }

    if(mdFallback){
      let out = header;
      ['PISMO_KOMPARYCJA','PISMO_PETITUM','PISMO_ZARZUTY','PISMO_UZASADNIENIE','PISMO_WNIOSKI_DOWODOWE'].forEach(k=>{
        if(md[k]) out += '<div class="crm-card"><div class="crm-card-h"><h3>'+esc(k.replace('PISMO_','').replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
      });
      return out;
    }

    let out = header;
    drafty.forEach(p=>{
      const data = (p.data||'').slice(0,10);
      out += `<div class="crm-card">
        <div class="crm-card-h"><h3>${esc(p.tytul||p.typ||'Pismo procesowe')} <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">${esc(data)} · ${esc(p.status||'draft')}${p.zrodlo?' · '+esc(p.zrodlo):''}</span></h3></div>
        ${p.tresc_md ? '<div style="padding:14px 18px;font:400 var(--dn-fs-base)/1.6 system-ui;white-space:pre-wrap;max-height:600px;overflow:auto;background:var(--bg-1,#0e0e0e);border-radius:var(--dn-r-xs);margin:0 14px 14px">'+esc(p.tresc_md.slice(0,5000))+(p.tresc_md.length>5000?'\n…(skrócono — pełna treść w DOCX)':'')+'</div>' : ''}
        <div style="padding:0 14px 14px;display:flex;gap:6px;flex-wrap:wrap">
          ${c.id ? '<a class="btn gold sm" href="/api/case/'+encodeURIComponent(c.id)+'/pismo/'+encodeURIComponent(p.id||'')+'/docx" target="_blank" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>DOCX</a>' : ''}
          <button class="btn ghost sm" onclick="goTab('edytor-pism')">Edytor pisma →</button>
        </div>
      </div>`;
    });
    return out;
  }

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Agent-9 Audyt + Agent-0 Synteza (szablon 10)
  // ═════════════════════════════════════════════════════════════
  function renderAnalizaAudyt(vc, c){
    const aud = vc.audyt_gate || {};
    const GATES = [
      {k:'gate_0', l:'Bramka 0 · Reżim i rola',           d:'KPC/KPK/KPA/PPSA — rygor pasuje do instancji i typu pisma?'},
      {k:'gate_1', l:'Bramka 1 · Terminy',                d:'termin? legitymacja? opłata UKSC/PPSA? granice zaskarżenia?'},
      {k:'gate_2', l:'Bramka 2 · Dowód',                  d:'KAŻDA teza ma D-XX? brak FAKT_NIEUDOWODNIONY'},
      {k:'gate_3', l:'Bramka 3 · Prawo (LEX)',            d:'LEX_TRACE ≥ progi? sygnatury istnieją? waliduj_pokrycie_lex'},
      {k:'gate_4', l:'Bramka 4 · Prowenancja',            d:'komparycja? petitum? podpis? 11 elementów briefu?'},
      {k:'gate_5', l:'Bramka 5 · Zarzuty',                d:'apelacja/kasacja: fragment wyroku? format art.? wpływ ≥100 zn?'},
      {k:'gate_6', l:'Bramka 6 · Styl i język',           d:'hedging? mosty TEZA→NORMA→AUTORYTET→SKUTEK? gęstość formuł?'},
    ];
    const passCount = GATES.filter(g => aud[g.k] && aud[g.k].pass).length;
    const synt = vc.synteza_strategiczna || '';
    const arm = vc.armata_glowna || {};
    const armZ = vc.armata_zapasowa || {};
    const md = vc.analiza_sekcje_md || {};
    const mdFallbackAudyt = md.GATE_0 || md.GATE_1 || md.KONKLUZJA_AUDYTU;
    const mdFallbackSynteza = md.SYNTEZA_STRATEGICZNA || md.ARMATA_GLOWNA || md.ARMATA_ZAPASOWA;
    const mdFallback = mdFallbackAudyt || mdFallbackSynteza;
    const hasData = Object.keys(aud).length > 0 || synt || arm.tytul || arm.tresc || armZ.tytul || mdFallback;

    // Dwa headery — Agent-9 (audyt) i Agent-0 (synteza), bo sekcja 10 obejmuje obu
    const headerAudyt = __subTabHeader({
      szablon: '10a', agentKey: 'agent-9-audyt',
      tytul: 'Audyt Bramki 0–6 · końcowa walidacja',
      lac: 'Custos qualitatis',
      misja: 'Końcowa walidacja w 7 bramkach Gate 0–6. Bez 7/7 PASS pismo NIE jest dopuszczone do złożenia. Każda bramka ma WERDYKT (PASS/FAIL) z konkretnym uzasadnieniem. Blokada krytyczna = FAIL → pismo wraca do Danaco Styl (Redactor plenus).',
    });
    const headerSynteza = __subTabHeader({
      szablon: '10b', agentKey: 'agent-0-orchestrator',
      tytul: 'Synteza strategiczna + selekcja armaty głównej',
      lac: 'Advocatus principalis',
      misja: 'Synteza WSZYSTKICH raportów Agentów 1-6 i SELEKCJA ARMATY GŁÓWNEJ (1, max 2 kandydatów). Decyzja ostateczna kierunku procesowego — przedstawiona Operatorowi do akceptacji. Most argumentacyjny TEZA→NORMA→AUTORYTET→SKUTEK obowiązkowy.',
    });

    if(!hasData){
      return headerAudyt + headerSynteza + '<div class="crm-empty" style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)"><div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:8px">Audyt + synteza nie zostały wygenerowane</div><div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3)">Uruchom <strong>Danaco Gate · Custos qualitatis (Audyt)</strong> po zakończeniu pisma. <strong>Danaco Orchestrator · Advocatus principalis</strong> wybiera armatę główną po komponentach analitycznych 1-6.</div></div>';
    }

    let out = headerAudyt;

    // Sekcja AUDYT
    if(Object.keys(aud).length){
      const verdict = passCount === 7 ? 'PASS 7/7' : passCount + '/7';
      const verdictCls = passCount === 7 ? 'tag-active' : passCount >= 5 ? 'tag-waiting' : 'tag-urgent';
      out += '<div class="crm-card" style="border-left:3px solid '+(passCount===7?'var(--green,#4a7a60)':passCount>=5?'var(--amber,#8a6820)':'var(--red,#a04040)')+'">'+
        '<div class="crm-card-h"><h3>Konkluzja audytu · <span class="tag '+verdictCls+'">'+esc(verdict)+'</span></h3></div>'+
        '<div style="padding:14px 18px">'+ GATES.map(G=>{
          const v = aud[G.k] || {};
          const ok = v.pass;
          const ic = ok ? '✓' : (v.tresc ? '✗' : '–');
          const col = ok ? 'var(--green,#4a7a60)' : (v.tresc ? 'var(--red,#a04040)' : 'var(--text-4)');
          return '<div style="padding:8px 0;border-bottom:1px solid var(--border-subtle)"><div style="display:flex;align-items:flex-start;gap:10px"><span style="font:700 var(--dn-fs-lg) system-ui;color:'+col+';min-width:20px">'+ic+'</span><div style="flex:1"><div style="font:600 var(--dn-fs-base) system-ui">'+esc(G.l)+'</div><div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:2px">'+esc(G.d)+'</div>'+(v.tresc?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin-top:6px;padding:8px;background:var(--surface);border-radius:var(--dn-r-xs);white-space:pre-wrap">'+esc(v.tresc)+'</div>':'')+'</div></div></div>';
        }).join('') + '</div>'+
        (aud.konkluzja ? '<div style="padding:14px 18px;background:var(--surface);font:500 var(--dn-fs-base)/1.6 system-ui;border-top:1px solid var(--border-subtle)"><strong>Konkluzja:</strong> '+esc(aud.konkluzja)+'</div>' : '')+
      '</div>';
    }

    // MD fallback dla audytu
    if(mdFallbackAudyt){
      ['GATE_0','GATE_1','GATE_2','GATE_3','GATE_4','GATE_5','GATE_6','KONKLUZJA_AUDYTU'].forEach(k=>{
        if(md[k]) out += '<div class="crm-card"><div class="crm-card-h"><h3>'+esc(k.replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
      });
    }

    // Header Agent-0 Synteza
    out += headerSynteza;

    if(synt){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Synteza strategiczna</h3></div><div style="padding:14px 18px;font:400 var(--dn-fs-base)/1.6 system-ui;white-space:pre-wrap">'+esc(synt)+'</div></div>';
    }

    if(arm.tytul || arm.tresc){
      out += '<div class="crm-card" style="border-left:3px solid var(--gold,#aa8748);background:rgba(170,135,72,0.06)"><div class="crm-card-h"><h3>★ Armata główna</h3></div><div style="padding:14px 18px">'+
        (arm.tytul ? '<div style="font:700 var(--dn-fs-md) var(--ff-s);color:var(--gold-dark,#8a6820);margin-bottom:6px">'+esc(arm.tytul)+'</div>' : '')+
        (arm.norma ? '<div style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--text-2);margin-bottom:8px">'+esc(arm.norma)+'</div>' : '')+
        (arm.uzasadnienie || arm.tresc ? '<div style="font:400 var(--dn-fs-base)/1.6 system-ui;white-space:pre-wrap">'+esc(arm.uzasadnienie||arm.tresc)+'</div>' : '')+
      '</div></div>';
    }

    if(armZ.tytul || armZ.tresc){
      out += '<div class="crm-card"><div class="crm-card-h"><h3>Armata zapasowa</h3></div><div style="padding:14px 18px">'+
        (armZ.tytul ? '<div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:6px">'+esc(armZ.tytul)+'</div>' : '')+
        (armZ.uzasadnienie || armZ.tresc ? '<div style="font:400 var(--dn-fs-base)/1.6 system-ui;white-space:pre-wrap">'+esc(armZ.uzasadnienie||armZ.tresc)+'</div>' : '')+
      '</div></div>';
    }

    if(mdFallbackSynteza){
      ['SYNTEZA_STRATEGICZNA','ARMATA_GLOWNA','ARMATA_ZAPASOWA','DECYZJA_OPERATORA','RYZYKA_KONCOWE'].forEach(k=>{
        if(md[k] && !((k==='SYNTEZA_STRATEGICZNA' && synt) || (k==='ARMATA_GLOWNA' && (arm.tytul||arm.tresc)) || (k==='ARMATA_ZAPASOWA' && (armZ.tytul||armZ.tresc)))){
          out += '<div class="crm-card"><div class="crm-card-h"><h3>'+esc(k.replace(/_/g,' '))+'</h3></div><div style="padding:14px 18px">'+__mdMiniHtml(md[k])+'</div></div>';
        }
      });
    }

    return out;
  }

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: MATRYCA PIPELINE CRS (10 agentów + 5 modułów)
  //  Wstrzykiwana do pulpitu sprawy (#ps-pipeline) i sekcji audytu.
  //  Klik wiersza → openProtokolExport(agentKey) (z walidacją kolejności).
  // ═════════════════════════════════════════════════════════════
  // Zależności agentów: agent X wymaga zakończenia agentów z `wymaga`.
  const AGENT_DEPS = {
    'agent-0-orchestrator':        ['agent-1-mapa','agent-2-dekonstrukcja','agent-3-lex','agent-4-subsumpcja-klasyczna','agent-5-subsumpcja-kreatywna','agent-6-contra'],
    'agent-1-mapa':                [],
    'agent-1-karta':               ['agent-1-mapa'],
    'agent-2-dekonstrukcja':       ['agent-1-mapa'],
    'agent-3-lex':                 ['agent-1-mapa','agent-2-dekonstrukcja'],
    'agent-4-subsumpcja-klasyczna':['agent-1-mapa','agent-3-lex'],
    'agent-5-subsumpcja-kreatywna':['agent-1-mapa','agent-3-lex'],
    'agent-6-contra':              ['agent-4-subsumpcja-klasyczna'],
    'agent-7-brief':               ['agent-0-orchestrator'],
    'agent-8-redaktor':            ['agent-7-brief'],
    'agent-9-audyt':               ['agent-8-redaktor'],
  };

  // Mapowanie preset → klucz w vault.cases[].agent_status
  const PRESET_TO_AGENT_STATUS = {
    'agent-0-orchestrator':        'agent_0_orchestrator',
    'agent-1-mapa':                'agent_1_mapa',
    'agent-1-karta':               'agent_1_karta',
    'agent-2-dekonstrukcja':       'agent_2_dekonstrukcja',
    'agent-3-lex':                 'agent_3_lex',
    'agent-4-subsumpcja-klasyczna':'agent_4_subsumpcja_klasyczna',
    'agent-5-subsumpcja-kreatywna':'agent_5_subsumpcja_kreatywna',
    'agent-6-contra':              'agent_6_contra',
    'agent-7-brief':               'agent_7_brief',
    'agent-8-redaktor':            'agent_8_redaktor',
    'agent-9-audyt':               'agent_9_audyt',
    'danaco-strategia':            'danaco_strategia',
    'danaco-mowa':                 'danaco_mowa',
    'danaco-egzekucja':            'danaco_egzekucja',
    'danaco-koszty':               'danaco_koszty',
    'danaco-zarzuty':              'danaco_zarzuty',
  };

  // Status agenta dla danej sprawy
  function getAgentStatus(vc, presetKey){
    const k = PRESET_TO_AGENT_STATUS[presetKey];
    if(!k || !vc || !vc.agent_status) return {status:'pending', last_run:'', sections:[]};
    return vc.agent_status[k] || {status:'pending', last_run:'', sections:[]};
  }

  // Realne pokrycie merytoryczne zależności (nie sam stempel 'completed').
  // status 'completed' jest stemplowany w hub-crm.js już na 1 linię treści w 1 sekcji
  // (keys.some), więc do oceny „dane wejściowe gotowe" trzeba progu na realnych polach.
  // Zwraca true gdy nie znamy progu dla danego agenta (nie blokujemy nieznanych zależności).
  function depKompletna(vc, presetKey){
    if(!vc) return false;
    switch(presetKey){
      case 'agent-1-mapa':
        return (Array.isArray(vc.stan_faktyczny) ? vc.stan_faktyczny.length : 0) >= 1
            && (Array.isArray(vc.kalendarium) ? vc.kalendarium.length : 0) >= 1;
      case 'agent-2-dekonstrukcja':
        return (((vc.dekonstrukcja && vc.dekonstrukcja._meta && vc.dekonstrukcja._meta.liczba_znalezisk) || 0) >= 1);
      case 'agent-3-lex':
        return (Array.isArray(vc.lex_trace) ? vc.lex_trace.length : 0) > 0;
      default:
        return true;  // brak zdefiniowanego progu → nie blokuj
    }
  }

  // Czy zależności zakończone? (status 'completed' ORAZ realne pokrycie danych)
  function depsSpełnione(vc, presetKey){
    const deps = AGENT_DEPS[presetKey] || [];
    return deps.every(d => getAgentStatus(vc, d).status === 'completed' && depKompletna(vc, d));
  }

  window.crmRenderPipelineMatrix = function(){
    const target = document.getElementById('ps-pipeline');
    if(!target) return;
    const vc = getCurrentVaultCase();
    if(!vc){ target.innerHTML = '<div style="padding:14px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui">Wybierz sprawę aby zobaczyć pipeline silnika</div>'; return; }

    // Pełny katalog komponentów systemu CRS (10 etapów / 32 komponenty)
    // Pobierz z window.__CRS_AGENTS który eksportuje hub-edytor.js
    const AGENTS_LIST = (window.__CRS_AGENTS || []).slice();
    if(!AGENTS_LIST.length){ target.innerHTML = '<div style="padding:14px;color:var(--text-4)">Lista agentów niedostępna — sprawdź hub-edytor.js</div>'; return; }

    // Mapa nazw WYŚWIETLANYCH (Front A L2, D-B): „Agent-N <rola>" → „Danaco X · <rola łacińska>".
    // WYŁĄCZNIE prezentacja — nie zmienia a.lab/a.key ani żadnego pola danych/logiki/vault.
    // Klucz = a.key (preset); gdy brak trafienia — strip prefiksu „Agent-N" z etykiety.
    const __DANACO_NAZWA_DISP = {
      'agent-0-orchestrator':          'Danaco Orchestrator · Advocatus principalis',
      'agent-1-mapa':                  'Danaco Diagnostic · Inventarium causae',
      'agent-1-karta':                 'Danaco Gate · Custos qualitatis',
      'agent-2-dekonstrukcja':         'Danaco Diagnostic · Advocatus dissecans',
      'agent-3-lex':                   'Danaco Lex · Inquisitor iuris',
      'agent-4-subsumpcja-klasyczna':  'Danaco Ratio · Subsumptor evidens',
      'agent-5-subsumpcja-kreatywna':  'Danaco Flow · Subsumptor inveniens',
      'agent-6-contra':                'Danaco Contra · Advocatus diaboli',
      'agent-7-brief':                 'Danaco Studio · Redactor brevis',
      'agent-8-redaktor':              'Danaco Styl · Redactor plenus',
      'agent-9-audyt':                 'Danaco Gate · Custos qualitatis',
    };
    function __danacoLabDisp(a){
      const baza = (a && a.lab) || '';
      if(a && a.key && __DANACO_NAZWA_DISP[a.key]){
        // Dołącz ewentualny opis po myślniku z oryginalnej etykiety (np. „— Mapa sprawy").
        const ogon = baza.replace(/^[★\s]*Agent-\d+[^—–-]*/i, '').trim();
        return __DANACO_NAZWA_DISP[a.key] + (ogon ? ' ' + ogon : '');
      }
      // Fallback: usuń sam token „Agent-N" gdy klucz nieznany (np. nowy komponent).
      return baza.replace(/\bAgent-(\d+)\b/gi, 'Danaco $1');
    }

    function rowFor(a){
      const st = getAgentStatus(vc, a.key);
      const status = st.status || 'pending';
      const statusBadge = {
        'completed':   '<span class="ps-pl-st ps-pl-ok">✓ COMPLETED</span>',
        'in_progress': '<span class="ps-pl-st ps-pl-prog">IN PROGRESS</span>',
        'skipped':     '<span class="ps-pl-st ps-pl-skip">⊘ SKIPPED</span>',
        'pending':     '<span class="ps-pl-st ps-pl-pend">○ PENDING</span>',
      }[status] || '<span class="ps-pl-st ps-pl-pend">○ PENDING</span>';
      const last = st.last_run ? window.__danacoData.sformatuj(st.last_run, {day:'numeric',month:'short'}) : '—';
      const aktywny = isAgentAktywny(a.key);
      const depsOK = depsSpełnione(vc, a.key);
      const blokada = !aktywny || !depsOK;
      const tytulBtn = !aktywny ? 'Komponent wyłączony w Konfiguracji prompt'
                     : !depsOK ? 'Wymaga zakończenia: ' + (AGENT_DEPS[a.key]||[]).join(', ')
                     : 'Wywołaj '+__danacoLabDisp(a)+' z Claude.ai (silnik)';
      return `
        <div class="ps-pl-row ${blokada?'ps-pl-block':''}">
          <div class="ps-pl-lab">${__danacoLabDisp(a)}${a.szablon ? ' <span class="ps-pl-szb"></span>' : ''}</div>
          <div class="ps-pl-status">${statusBadge}</div>
          <div class="ps-pl-last">${last}</div>
          <button class="ps-pl-btn" data-agent="${a.key}" ${blokada?'disabled':''} title="${tytulBtn.replace(/"/g,'&quot;')}">
            ${status==='completed' ? '↻ Wznów' : 'Uruchom'}
          </button>
        </div>
      `;
    }

    // ── CUTOVER F6: POSTĘP W 7 ETAPACH (Start→Renewal), nie w 32 komponentach ──
    // Operator widzi 7 ETAPÓW jako jednostek postępu (kanon silnika
    // danaco_kontrakty.etapy_runtime.ETAPY_PIPELINE). Komponenty (dawne „agenty")
    // pozostają DOSTĘPNE jako rozwijane akcje wewnątrz etapu — funkcjonalność
    // (openProtokolExport per komponent) NIETKNIĘTA; zmienia się TYLKO prezentacja
    // postępu (34→7). Bramki kontrolne i orkiestracja (Gate/Orchestrator/Rejestr/
    // Most/Tools wewn.) NALEŻĄ DO ORCHESTRATORA — nie są pokazywane operatorowi jako
    // jego akcje (etap=null → pomijane w warstwie postępu). Most/vault/POLA_SYNC bez zmian.
    const __ETAPY_7 = [
      {id:'start',     nr:1, lab:'Start',     opis:'Przyjęcie i ramowanie sprawy'},
      {id:'akta',      nr:2, lab:'Akta',      opis:'Analiza akt i dowodu'},
      {id:'lexratio',  nr:3, lab:'LexRatio',  opis:'Prawo i subsumpcja'},
      {id:'strategia', nr:4, lab:'Strategia', opis:'Strategia, kontra, prognoza, ugoda'},
      {id:'redakcja',  nr:5, lab:'Redakcja',  opis:'Redakcja i kontrola pisma'},
      {id:'flex',      nr:6, lab:'Flex',      opis:'Prowadzenie postępowania (egzekucja, doręczenia)'},
      {id:'renewal',   nr:7, lab:'Renewal',   opis:'Aktualizacja sprawy w toku'},
    ];
    // Przypisanie komponentu (a.key, slug danaco-*) → JEDEN z 7 etapów (spec §1.2).
    // null = byt Orchestratora/infrastruktury (Orchestrator/Rejestr/Tools/Most/Gate) —
    // NIE pokazywany operatorowi jako jednostka postępu (bramki należą do Orchestratora).
    const __KOMPONENT_DO_ETAPU = {
      'danaco-orchestrator': null, 'danaco-rejestr': null,
      'danaco-tools': null,        'danaco-most': null,
      'danaco-gate': null,         'danaco-sedzia': null,
      'danaco-entry':'start','danaco-case':'start','danaco-forum':'start','danaco-koszty':'start',
      'danaco-diagnostic':'akta','danaco-proof':'akta',
      'danaco-lex':'lexratio','danaco-orzecznictwo':'lexratio','danaco-zgodnosc':'lexratio',
      'danaco-ratio':'lexratio','danaco-flow':'lexratio',
      'danaco-contra':'strategia','danaco-armata':'strategia','danaco-trigger':'strategia',
      'danaco-prognoza':'strategia','danaco-ugoda':'strategia',
      'danaco-studio':'redakcja','danaco-styl':'redakcja','danaco-zarzuty':'redakcja','danaco-zabezpieczenie':'redakcja',
      'danaco-reach':'flex','danaco-egzekucja':'flex','danaco-doreczenia':'flex',
      'danaco-update':'renewal','danaco-event':'renewal','danaco-terminy':'renewal',
    };
    // Status komponentu rozwiązywany przez KOMPONENT_TO_PRESET → PRESET_TO_AGENT_STATUS
    // (a.key to slug danaco-*, a agent_status trzyma klucze presetowe). Funkcja
    // getAgentStatus(vc, presetKey) pozostaje jedynym źródłem stanu (vault) — agregat
    // poniżej to czysta projekcja, nie nowy stan.
    function __statusKomponentu(a){
      const presetKey = (typeof KOMPONENT_TO_PRESET === 'object' && KOMPONENT_TO_PRESET[a.key]) || a.key;
      return getAgentStatus(vc, presetKey);
    }
    // Agregat etapu: completed gdy wszystkie aktywne komponenty completed; in_progress
    // gdy choć jeden tknięty; pending gdy żaden. (Skipped traktowane jak completed dla
    // domknięcia etapu — komponent świadomie pominięty nie blokuje postępu etapu.)
    function __agregatEtapu(komponenty){
      const akt = komponenty.filter(a => isAgentAktywny((KOMPONENT_TO_PRESET[a.key]||a.key)));
      const baza = akt.length ? akt : komponenty;
      let done=0, prog=0, total=0;
      baza.forEach(a => {
        const s = (__statusKomponentu(a).status)||'pending';
        total++;
        if(s==='completed' || s==='skipped') done++;
        else if(s==='in_progress') prog++;
      });
      if(total && done===total) return {status:'completed', done, total};
      if(prog>0 || done>0)       return {status:'in_progress', done, total};
      return {status:'pending', done, total};
    }

    const sekcjeHtml = __ETAPY_7.map(et => {
      const komponenty = AGENTS_LIST.filter(a => __KOMPONENT_DO_ETAPU[a.key] === et.id);
      const agg = __agregatEtapu(komponenty);
      const badge = {
        'completed':   '<span class="ps-pl-st ps-pl-ok">✓ ETAP ZAMKNIĘTY</span>',
        'in_progress': '<span class="ps-pl-st ps-pl-prog">W TOKU</span>',
        'pending':     '<span class="ps-pl-st ps-pl-pend">○ OCZEKUJE</span>',
      }[agg.status] || '<span class="ps-pl-st ps-pl-pend">○ OCZEKUJE</span>';
      const progLab = agg.total ? `${agg.done}/${agg.total}` : '—';
      const subRows = komponenty.map(rowFor).join('');
      return `
        <div class="ps-pl-etap" data-etap="${et.id}">
          <div class="ps-pl-etap-head" data-etap-toggle="${et.id}">
            <div class="ps-pl-etap-nr">${et.nr}</div>
            <div class="ps-pl-etap-lab"><b>${et.lab}</b><span class="ps-pl-etap-opis">${et.opis}</span></div>
            <div class="ps-pl-etap-st">${badge}</div>
            <div class="ps-pl-etap-prog">${progLab}</div>
            <div class="ps-pl-etap-caret">▸</div>
          </div>
          <div class="ps-pl-etap-body" style="display:none">
            ${subRows || '<div class="ps-pl-etap-empty">Brak komponentów przypisanych do etapu.</div>'}
          </div>
        </div>
      `;
    }).join('');

    target.innerHTML = `
      <div class="ps-pl-head">
        <div class="ps-pl-h-lab">Etap pipeline (postęp)</div>
        <div class="ps-pl-h-st">Status</div>
        <div class="ps-pl-h-last">Komponenty</div>
        <div class="ps-pl-h-act"></div>
      </div>
      ${sekcjeHtml}
    `;

    // Rozwijanie etapu — pokaż/ukryj komponenty (akcje per-komponent zachowane).
    target.querySelectorAll('[data-etap-toggle]').forEach(h => {
      h.addEventListener('click', (ev) => {
        if(ev.target.closest('.ps-pl-btn')) return;  // klik w przycisk komponentu nie zwija
        const wrap = h.parentElement;
        const body = wrap.querySelector('.ps-pl-etap-body');
        const open = body.style.display !== 'none';
        body.style.display = open ? 'none' : '';
        wrap.classList.toggle('ps-pl-etap-open', !open);
      });
    });

    // Klik → otwiera modal eksportu z preset (komponent w rozwiniętym etapie).
    target.querySelectorAll('.ps-pl-btn[data-agent]').forEach(btn => {
      btn.addEventListener('click', () => {
        const a = btn.dataset.agent;
        if(typeof window.openProtokolExport === 'function') window.openProtokolExport(a);
      });
    });

    // Wstrzyknij styl raz
    if(!document.getElementById('ps-pl-styles')){
      const s = document.createElement('style');
      s.id = 'ps-pl-styles';
      s.textContent = `
        .ps-pl-head{display:grid;grid-template-columns:1fr 130px 70px 110px;gap:8px;padding:8px 10px;
          font:600 var(--dn-fs-xs) Inter,system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:1px;
          border-bottom:1px solid var(--border-subtle);margin-bottom:4px}
        .ps-pl-section-lab{font:600 var(--dn-fs-xs) Inter,system-ui;color:var(--gold-dark);
          text-transform:uppercase;letter-spacing:1.5px;padding:10px 10px 4px;background:var(--gold-ghost);
          margin-top:4px;border-radius:var(--dn-r-xs)}
        .ps-pl-row{display:grid;grid-template-columns:1fr 130px 70px 110px;gap:8px;align-items:center;
          padding:7px 10px;border-bottom:1px solid var(--border-subtle);font:400 var(--dn-fs-sm) Inter,system-ui}
        .ps-pl-row:hover{background:var(--hover)}
        .ps-pl-row.ps-pl-block{opacity:0.55}
        .ps-pl-lab{color:var(--text);font-weight:500}
        .ps-pl-szb{font-size:var(--dn-fs-xs);opacity:0.7;margin-left:4px}
        .ps-pl-st{font:600 var(--dn-fs-xs) JetBrains Mono,monospace;padding:2px 8px;border-radius:var(--dn-r-xl);text-transform:uppercase;letter-spacing:0.5px;white-space:nowrap}
        .ps-pl-ok{background:rgba(74,122,96,0.10);color:var(--green)}
        .ps-pl-prog{background:rgba(138,104,32,0.10);color:var(--amber)}
        .ps-pl-skip{background:rgba(0,0,0,0.06);color:var(--text-4)}
        .ps-pl-pend{background:rgba(0,0,0,0.04);color:var(--text-3)}
        .ps-pl-last{font:400 var(--dn-fs-xs) JetBrains Mono,monospace;color:var(--text-3)}
        .ps-pl-btn{height:26px;padding:0 10px;background:var(--card);border:1px solid var(--gold);
          border-radius:var(--dn-r-xs);font:600 var(--dn-fs-xs) Inter,system-ui;color:var(--gold-dark);cursor:pointer;
          transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s}
        .ps-pl-btn:hover{background:var(--gold-ghost)}
        .ps-pl-btn:disabled{background:var(--surface);border-color:var(--border-subtle);
          color:var(--text-4);cursor:not-allowed}
        /* ── CUTOVER F6: wiersze 7 ETAPÓW (jednostki postępu) ── */
        .ps-pl-etap{border-bottom:1px solid var(--border-subtle)}
        .ps-pl-etap-head{display:grid;grid-template-columns:28px 1fr 150px 70px 20px;gap:8px;align-items:center;
          padding:9px 10px;cursor:pointer;font:400 var(--dn-fs-base) Inter,system-ui}
        .ps-pl-etap-head:hover{background:var(--hover)}
        .ps-pl-etap-nr{width:24px;height:24px;border-radius:50%;background:var(--gold-ghost);
          color:var(--gold-dark);font:700 var(--dn-fs-sm) Inter,system-ui;display:flex;align-items:center;justify-content:center}
        .ps-pl-etap-lab{display:flex;flex-direction:column;line-height:1.25}
        .ps-pl-etap-lab b{color:var(--text);font-weight:600;font-size:var(--dn-fs-base)}
        .ps-pl-etap-opis{color:var(--text-3);font:400 var(--dn-fs-xs) system-ui}
        .ps-pl-etap-st{text-align:left}
        .ps-pl-etap-prog{font:600 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--text-3);text-align:center}
        .ps-pl-etap-caret{color:var(--text-4);font-size:var(--dn-fs-xs);transition:transform 0.15s;text-align:center}
        .ps-pl-etap-open .ps-pl-etap-caret{transform:rotate(90deg)}
        .ps-pl-etap-body{background:var(--surface);padding:2px 0 6px 10px;border-left:2px solid var(--gold-ghost);margin-left:14px}
        .ps-pl-etap-empty{padding:8px 12px;color:var(--text-4);font:400 var(--dn-fs-xs) system-ui}
      `;
      document.head.appendChild(s);
    }
  };

  // Hook do switchCaseTab — gdy user wchodzi w "pulpit-sprawy", odśwież matrycę
  (function hookPulpitMatryca(){
    if(typeof window.switchCaseTab !== 'function'){ setTimeout(hookPulpitMatryca, 300); return; }
    if(window.switchCaseTab.__crsPipelineHooked) return;
    const _orig = window.switchCaseTab;
    window.switchCaseTab = function(tabId){
      const r = _orig.apply(this, arguments);
      try { if(tabId === 'pulpit-sprawy') setTimeout(() => window.crmRenderPipelineMatrix && window.crmRenderPipelineMatrix(), 100); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:3481'); }
      return r;
    };
    window.switchCaseTab.__crsPipelineHooked = true;
  })();

  // ═════════════════════════════════════════════════════════════
  //  RENDERER: Historia sprawy — chronologia audytowa
  // ═════════════════════════════════════════════════════════════
  window.crmRenderHistoria = function(){
    // Sekcja "historia" w HTML — sprawdzam kontener
    let target = document.getElementById('historia-container');
    if(!target){
      const sec = document.getElementById('historia');
      if(!sec) return;
      target = document.createElement('div');
      target.id = 'historia-container';
      sec.appendChild(target);
    }
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }

    // Zbierz wszystkie eventy chronologicznie
    const events = [];
    (vc.dziennik||[]).forEach(d=>events.push({ts:d.data||d.timestamp||'', typ:'dziennik', ic:'', title:(d.akcja||d.opis||'czynność procesowa'), body:d.uwagi||d.detal||'', who:d.kto||''}));
    (vc.sesje_claude||[]).forEach(s=>events.push({ts:s.data||'', typ:'claude', ic:'', title:'Sesja Claude · '+(s.preset||s.status||s.id||''), body:(s.sekcje_zaimportowane||[]).join(', '), who:''}));
    (vc.audyt_log||[]).forEach(a=>{
      const pass = /^PASS|^ZALICZ/i.test((a.konkluzja||a.PASS||'')+'');
      events.push({ts:a.data||'', typ:'audyt', ic:pass?'✓':'✗', title:'Audyt Danaco Gate · Custos qualitatis · '+(a.pismo_id||'')+(pass?' · PASS':' · FAIL'), body:a.konkluzja||'', who:''});
    });
    (vc.lex_trace||[]).forEach(t=>events.push({ts:t.data||t.ts||'', typ:'lex', ic:'', title:'LEX · '+(t.operacja||t.op||'?')+(t.art?' · '+t.art:''), body:t.uzasadnienie||t.kontekst||'', who:''}));

    events.sort((a,b)=>(b.ts||'').localeCompare(a.ts||''));  // newest first

    const COLORS = {dziennik:'var(--gold,#aa8748)', claude:'var(--blue,#4a6a8a)', audyt:'var(--green,#4a7a60)', lex:'var(--purple,#7a4a8a)'};

    target.innerHTML =
      '<div class="row" style="gap:10px;margin-bottom:14px"><div style="flex:1"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4)">Chronologia audytowa · '+events.length+' zdarzeń</div><div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:2px">Połączony feed: dziennik czynności + sesje Claude + audyt Danaco Gate (Custos qualitatis) + LEX_TRACE</div></div></div>'+
      (events.length ? '<div style="position:relative;padding-left:30px;border-left:2px solid var(--border-subtle)">'+
        events.map(e=>{
          const col = COLORS[e.typ] || 'var(--text-3)';
          const dt = (e.ts||'').replace('T',' ').slice(0,16);
          return '<div style="position:relative;padding:10px 0 10px 14px;border-bottom:1px solid var(--border-subtle)">'+
            '<span style="position:absolute;left:-38px;top:14px;width:14px;height:14px;border-radius:50%;background:'+col+';box-shadow:0 0 0 3px var(--bg-1,#0e0e0e);text-align:center;font-size:var(--dn-fs-xs);line-height:14px;color:#fff">'+e.ic+'</span>'+
            '<div class="row between" style="margin-bottom:2px"><div style="font:600 var(--dn-fs-base) system-ui">'+esc(e.title)+'</div><div style="font:400 var(--dn-fs-xs) JetBrains Mono,monospace;color:var(--text-4)">'+esc(dt)+'</div></div>'+
            (e.body ? '<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:2px">'+esc(e.body)+'</div>' : '')+
            (e.who ? '<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4);margin-top:2px">— '+esc(e.who)+'</div>' : '')+
          '</div>';
        }).join('')+
      '</div>' : '<div class="crm-empty">Brak zarejestrowanych zdarzeń. Pierwsze sesje z Claude, akcje w dzienniku i audyty pojawią się tutaj automatycznie.</div>');
  };

  // ═════════════════════════════════════════════════════════════
  //  Hook routera
  // ═════════════════════════════════════════════════════════════
  (function hookRouter(){
    function tryHook(){
      if(typeof window.switchCaseTab !== 'function'){ setTimeout(tryHook, 200); return; }
      if(window.switchCaseTab.__protokolHooked) return;
      const _s = window.switchCaseTab;
      window.switchCaseTab = function(tabId){
        const r = _s.apply(this, arguments);
        try {
          if(tabId==='mapa') crmRenderMapa();
          if(tabId==='akta-sprawy' || tabId==='akta') crmRenderAktaSprawy();
          if(tabId==='lex-sprawa') crmRenderLexSprawa();
          if(tabId==='notatki-sprawy') crmRenderNotatkiSprawy();
          if(tabId==='terminarz-sprawy') crmRenderTerminarzSprawy();
          if(tabId==='analiza') crmRenderAnaliza && crmRenderAnaliza();
          if(tabId==='historia') crmRenderHistoria && crmRenderHistoria();
        } catch(e){ console.warn('[protokol] hook', e); }
        try {
          if(typeof window.ensureClaudeBridge === 'function') window.ensureClaudeBridge();
        } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:3554'); }
        return r;
      };
      window.switchCaseTab.__protokolHooked = true;
    }
    tryHook();
  })();

  // ═════════════════════════════════════════════════════════════
  //  FAZA 3.8 — BANNERY OSTRZEGAWCZE
  //  Każda sekcja per-case dostaje banner gdy brak danych wejściowych dla agenta.
  // ═════════════════════════════════════════════════════════════
  function injectMissingDataBanner(sectionId, agentKey){
    const sec = document.getElementById(sectionId);
    if(!sec) return;
    const vc = getCurrentVaultCase();
    if(!vc) return;
    // Usuń poprzedni banner z tej sekcji
    sec.querySelectorAll('.crs-missing-banner').forEach(el => el.remove());

    const deps = AGENT_DEPS[agentKey] || [];
    // Dwie kategorie zależności:
    //  brak     — status != 'completed' (etap w ogóle nie ruszył)
    //  niepelne — status == 'completed', ale dane poniżej progu merytorycznego (zalążek)
    const brak = deps.filter(d => getAgentStatus(vc, d).status !== 'completed');
    const niepelne = deps.filter(d => getAgentStatus(vc, d).status === 'completed' && !depKompletna(vc, d));
    if(!brak.length && !niepelne.length) return;

    const labA = (PRESETY[agentKey] && PRESETY[agentKey].lab) || agentKey;
    const labChips = (arr) => arr.map(d => {
      const lab = (PRESETY[d] && PRESETY[d].lab) || d;
      return `<button class="crs-missing-link" data-go="${d}">${lab}</button>`;
    }).join(' · ');

    const banner = document.createElement('div');
    banner.className = 'crs-missing-banner' + (brak.length ? '' : ' crs-missing-banner-warn');
    const naglowek = brak.length
      ? `Brakuje danych wejściowych dla ${labA}`
      : `Etap rozpoczęty, dane niekompletne dla ${labA}`;
    const sekcjaBrak = brak.length
      ? `<div class="crs-missing-txt">Według reżimu silnika (SKILL.md §7) wcześniej powinny być zakończone:</div>
         <div class="crs-missing-deps">${labChips(brak)}</div>` : '';
    const sekcjaNiepelne = niepelne.length
      ? `<div class="crs-missing-txt">Etap zgłoszony jako ukończony, ale dane poniżej progu (zalążek) — uzupełnij przed uruchomieniem:</div>
         <div class="crs-missing-deps">${labChips(niepelne)}</div>` : '';
    banner.innerHTML = `
      <div class="crs-missing-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></div>
      <div class="crs-missing-body">
        <div class="crs-missing-h">${naglowek}</div>
        ${sekcjaBrak}
        ${sekcjaNiepelne}
      </div>
    `;
    // Wstaw na początek sekcji (po pierwszym banerze case-banner / .sec-head / .banner)
    const firstBanner = sec.querySelector('.case-banner, .banner, .sec-head');
    if(firstBanner) firstBanner.insertAdjacentElement('afterend', banner);
    else sec.insertBefore(banner, sec.firstChild);
    banner.querySelectorAll('[data-go]').forEach(el => {
      el.addEventListener('click', () => window.openProtokolExport && window.openProtokolExport(el.dataset.go));
    });
  }
  // Mapowanie sekcji → agent który wymaga danych
  // UWAGA: sekcje typu Mapa/Karta/Analiza/Memorandum są teraz prostą listą artefaktów + podgląd
  // (jak Akta), więc nie pokazujemy w nich bannera "Brakuje danych wejściowych".
  const SECTION_AGENT_MAP = {
    'etapy':       'agent-1-mapa',
    'powiazania':  'agent-2-dekonstrukcja',
    'strategia':   'agent-4-subsumpcja-klasyczna',
    'orzecznictwo':'agent-3-lex',
    'pismo':       'agent-7-brief',
    'audyt':       'agent-9-audyt',
  };
  // Hook do switchCaseTab — wstrzyknij banner gdy wchodzimy w sekcję
  (function hookMissingBanners(){
    if(typeof window.switchCaseTab !== 'function'){ setTimeout(hookMissingBanners, 300); return; }
    if(window.switchCaseTab.__crsMissingHooked) return;
    const _orig = window.switchCaseTab;
    window.switchCaseTab = function(tabId){
      const r = _orig.apply(this, arguments);
      try {
        const sec = (PRESETY && PRESETY[tabId]) ? null : tabId;
        // tabId w CASE_TABS ma sometimes 'sec' alias; sprawdź z mapowania
        const lookupId = tabId === 'akta' ? 'akta-sprawy' : tabId;
        const agentKey = SECTION_AGENT_MAP[tabId];
        if(agentKey){
          setTimeout(() => injectMissingDataBanner(tabId, agentKey), 200);
        }
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:3641'); }
      return r;
    };
    window.switchCaseTab.__crsMissingHooked = true;
  })();

  // ═════════════════════════════════════════════════════════════
  //  FAZA 4.9 — PISMO STUDIO: workflow Agent-7 → akceptacja → Agent-8
  // ═════════════════════════════════════════════════════════════
  // Zakładka #pismo dostaje 3-stopniowy wizualny banner workflow z aktualnym statusem każdego kroku
  // oraz blokadę Agent-8 dopóki brief Agent-7 nie zaakceptowany przez operatora.
  function injectPismoWorkflow(){
    const sec = document.getElementById('pismo');
    if(!sec) return;
    sec.querySelectorAll('.crs-pismo-workflow').forEach(el => el.remove());
    const vc = getCurrentVaultCase();
    if(!vc) return;

    const stA7 = getAgentStatus(vc, 'agent-7-brief');
    const stA8 = getAgentStatus(vc, 'agent-8-redaktor');
    const briefAccepted = !!(vc.decyzja_operatora && (vc.decyzja_operatora.status === 'accepted' || vc.decyzja_operatora.zaakceptowany));

    // ── NAPRAWA (audyt): bramkuj „gotowe" REALNĄ kompletnością, nie samym status==='completed' ──
    // status 'completed' jest stemplowany w hub-crm.js już na obecność JEDNEJ sekcji (keys.some),
    // więc badge musi liczyć faktyczne pokrycie briefu (11/11) oraz istnienie realnego draftu pisma.
    const briefEl = ['tytul','petitum','zarzuty','podstawy','stan_faktyczny','argumentacja','dowody','wnioski','zalaczniki','koszty','ryzyko'];
    const bp = vc.brief_pisma || {};
    const briefWyp = briefEl.filter(k => bp[k]).length;
    const briefKompletny = (briefWyp === 11);
    // Realny draft pisma — ten sam predykat co renderAnalizaRedaktor (vc.pisma / analiza_sekcje_md fallback)
    const _pismaArr = Array.isArray(vc.pisma) ? vc.pisma : [];
    const _md8 = vc.analiza_sekcje_md || {};
    const draftReal = _pismaArr.some(p => /draft|claude|agent-8|redaktor/i.test((p.status||'') + ' ' + (p.zrodlo||'')) && (p.tresc_md || p.tresc || p.plik_md || p.plik_docx))
                   || !!(_md8.PISMO_KOMPARYCJA || _md8.PISMO_PETITUM || _md8.PISMO_UZASADNIENIE || _md8.PISMO_ZARZUTY);
    const pismoGotowe = (stA8.status === 'completed') && draftReal;

    const step = (n, lab, status, action) => `
      <div class="crs-pismo-step crs-pismo-${status}">
        <div class="crs-pismo-step-num">${n}</div>
        <div class="crs-pismo-step-body">
          <div class="crs-pismo-step-lab">${lab}</div>
          <div class="crs-pismo-step-action">${action}</div>
        </div>
      </div>
    `;

    const w = document.createElement('div');
    w.className = 'crs-pismo-workflow';
    w.innerHTML = `
      <div class="crs-pismo-title">Workflow pisma (SKILL.md §2: <em>punctum controllationis Operatoris</em>)</div>
      <div class="crs-pismo-steps">
        ${step(1, 'Danaco Studio · Redactor brevis — Brief pisma (11 elementów)',
          briefKompletny ? 'ok' : ((briefWyp > 0 || stA7.status === 'in_progress') ? 'prog' : 'pend'),
          briefKompletny
            ? `<span class="crs-pismo-ok">✓ Brief gotowy (11/11) · ${stA7.last_run ? window.__danacoData.sformatuj(stA7.last_run) : ''}</span>
               <button class="btn ghost sm" onclick="openProtokolExport('agent-7-brief')">↻ Regeneruj brief</button>`
            : (briefWyp > 0
                ? `<span class="crs-pismo-warn">Brief częściowy (${briefWyp}/11) — uzupełnij</span>
                   <button class="btn ghost sm" onclick="openProtokolExport('agent-7-brief')">↻ Regeneruj brief</button>`
                : `<button class="btn gold sm" onclick="openProtokolExport('agent-7-brief')">Uruchom Danaco Studio (Redactor brevis)</button>`))}

        ${step(2, '★ PUNKT KONTROLNY OPERATORA — akceptacja briefu',
          briefAccepted ? 'ok' : (briefKompletny ? 'awaiting' : 'pend'),
          briefAccepted
            ? `<span class="crs-pismo-ok">✓ Brief zaakceptowany przez operatora</span>`
            : (briefKompletny
                ? `<span class="crs-pismo-warn">⚠ Brief oczekuje akceptacji</span>
                   <button class="btn gold sm" onclick="crmAkceptujBrief()">✓ Akceptuj brief</button>
                   <button class="btn ghost sm" onclick="crmZmienBrief()">✎ Zmień / odrzuć</button>`
                : `<span class="crs-pismo-pend">Czeka na komplet briefu (11/11) w kroku 1</span>`))}

        ${step(3, 'Danaco Styl · Redactor plenus — Pełne pismo procesowe (szablon A–J)',
          pismoGotowe ? 'ok' : (stA8.status === 'completed' ? 'prog' : (stA8.status === 'in_progress' ? 'prog' : (briefAccepted ? 'ready' : 'blocked'))),
          pismoGotowe
            ? `<span class="crs-pismo-ok">✓ Pismo gotowe · ${stA8.last_run ? window.__danacoData.sformatuj(stA8.last_run) : ''}</span>
               <button class="btn ghost sm" onclick="openProtokolExport('agent-8-redaktor')">↻ Regeneruj</button>
               <button class="btn gold sm" onclick="switchCaseTab('audyt')">→ Przejdź do audytu</button>`
            : (stA8.status === 'completed'
                ? `<span class="crs-pismo-warn">⚠ status zgłoszony przez silnik — brak pełnej treści pisma w sprawie</span>
                   <button class="btn gold sm" onclick="openProtokolExport('agent-8-redaktor')">↻ Uzupełnij pismo</button>`
                : (briefAccepted
                    ? `<button class="btn gold sm" onclick="openProtokolExport('agent-8-redaktor')">Uruchom Danaco Styl (Redactor plenus)</button>`
                    : `<button class="btn gold sm" disabled title="Wymaga akceptacji briefu w kroku 2">Zablokowane do akceptacji briefu</button>`)))}
      </div>
    `;
    const insertAfter = sec.querySelector('.section-label, .case-banner, .sec-head');
    if(insertAfter) insertAfter.insertAdjacentElement('afterend', w);
    else sec.insertBefore(w, sec.firstChild);
  }
  window.crmAkceptujBrief = async function(){
    const c = getCurrentCase(); if(!c){ toast('Brak sprawy', 'warn'); return; }
    const r = await apiMerge(c.id, { decyzja_operatora: {
      status: 'accepted', zaakceptowany: true, data: nowISO(), uwagi: ''
    }});
    if(r){ await reloadVault(); injectPismoWorkflow(); toast('Brief zaakceptowany — Agent-8 odblokowany', 'ok'); }
  };
  window.crmZmienBrief = async function(){
    const uwagi = prompt('Powód odrzucenia / uwagi do briefu:');
    if(uwagi === null) return;
    const c = getCurrentCase(); if(!c) return;
    const r = await apiMerge(c.id, { decyzja_operatora: {
      status: 'rejected', zaakceptowany: false, data: nowISO(), uwagi: uwagi || ''
    }});
    if(r){ await reloadVault(); injectPismoWorkflow(); toast('Brief odrzucony — wymaga regeneracji', 'warn'); }
  };
  // Hook do switchCaseTab dla #pismo
  (function hookPismoWorkflow(){
    if(typeof window.switchCaseTab !== 'function'){ setTimeout(hookPismoWorkflow, 300); return; }
    if(window.switchCaseTab.__crsPismoHooked) return;
    const _orig = window.switchCaseTab;
    window.switchCaseTab = function(tabId){
      const r = _orig.apply(this, arguments);
      try { if(tabId === 'pismo') setTimeout(injectPismoWorkflow, 200); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:3753'); }
      return r;
    };
    window.switchCaseTab.__crsPismoHooked = true;
  })();

  // ═════════════════════════════════════════════════════════════
  //  AUDYT JAKOŚCI — wizualizacja 10 bramek 0–9 (danaco-gate)
  // ═════════════════════════════════════════════════════════════
  // Sekcja #audyt → karty bramek z aktualnym statusem (PASS/FAIL/SKIP/POMINIĘTA)
  // wraz z raportem DanacoGate jeśli istnieje (vault.cases[].audyt_log).
  // k     = klucz KONFIGURACJI włącz/wyłącz (crs.gates[g.k]) — przestrzeń settings.json
  // src   = klucz WYNIKU producenta audytu (vc.audyt_gate['gate_N']) — przestrzeń silnika.
  // Producent (run_audit / vc.audyt_gate) dostarcza WYŁĄCZNIE gate_0..gate_6 (kanon 7/7,
  // jak renderAnalizaAudyt). Bramki 7–9 bez src → prezentowane jako POMINIĘTA, nie PENDING.
  const GATES_DEFS = [
    {k:'gate0_rezim',              src:'gate_0', n:'Bramka 0', lab:'Reżim i rola',            opis:'Właściwa procedura (KPC/KPK/KPA/PPSA/OP/KP), dopuszczalność drogi sądowej, forum.'},
    {k:'gate1_dopuszczalnosc',     src:'gate_1', n:'Bramka 1', lab:'Terminy', opis:'Terminy ustawowe, legitymacja procesowa, opłaty i koszty, doręczenia, granice zaskarżenia.'},
    {k:'gate2_pokrycie_dowodowe',  src:'gate_2', n:'Bramka 2', lab:'Dowód',            opis:'Każda teza ma przypisany dowód z pinpointem (k.NN). Teza bez dowodu = blokada wg poziomu.'},
    {k:'gate3_lex_trace',          src:'gate_3', n:'Bramka 3', lab:'Prawo (LEX)',           opis:'Każde stanowisko prawne poprzedzone wywołaniem bazy Danaco LEX; rejestr prowenancji + progi pokrycia per rygor.'},
    {k:'gate4_formalia_brief',     src:'gate_4', n:'Bramka 4', lab:'Prowenancja',           opis:'Pismo realizuje wszystkie 11 elementów zaakceptowanego briefu + formalia (komparycja, petitum, załączniki).'},
    {k:'gate5_zarzuty',            src:'gate_5', n:'Bramka 5', lab:'Zarzuty',        opis:'Format trójelementowy (rozstrzygnięcie + przepis + wpływ uchybienia), hierarchia, granice zaskarżenia.'},
    {k:'gate6_styl',               src:'gate_6', n:'Bramka 6', lab:'Styl i język', opis:'Hedging, mosty argumentacyjne TEZA→NORMA→AUTORYTET→SKUTEK, gęstość formuł, skala siły, pinpointy.'},
    {k:'gate7_graf',               n:'Bramka 7', lab:'Spójność grafu',        opis:'Wiodąca linia argumentacyjna spójna z subsumpcją, kontrargumentacją i ripostami czerwonego zespołu.'},
    {k:'gate8_cytat',              n:'Bramka 8', lab:'Wierność cytatu',              opis:'Każde powołane orzeczenie i przepis wierne źródłu z bazy LEX (kontrola wierności cytatu).'},
    {k:'gate9_prognoza',           n:'Bramka 9', lab:'Prognoza i audyt',         opis:'Spójność pisma z syntezą strategiczną i oceną szans (scoring/BATNA, próg ugodowy).'},
  ];
  // Normalizacja wartości bramki (string | obiekt) → 'PASS' | 'FAIL' | 'PENDING'
  // Spójna z _gateChip (hub-case-sections.js) i renderAnalizaAudyt (.pass).
  function __gateNorm(raw){
    if(raw == null) return null;
    if(typeof raw === 'object'){
      if(raw.pass === true) return 'PASS';
      if(raw.pass === false) return 'FAIL';
      raw = raw.status != null ? raw.status : (raw.wynik != null ? raw.wynik : '');
    }
    const s = String(raw);
    if(/pass|ok|zalicz/i.test(s)) return 'PASS';
    if(/fail|nie\s*zalicz|odrzu|blok/i.test(s)) return 'FAIL';
    return 'PENDING';
  }
  function injectAuditGates(){
    const host = document.getElementById('audit-gates-host');
    if(!host) return;
    const vc = getCurrentVaultCase();
    if(!vc){ host.innerHTML = '<div style="padding:14px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui">Wybierz sprawę.</div>'; return; }

    const crs = getCRSConfig();
    const gates = (crs.gates || {});
    // ── NAPRAWA (audyt): czytać REALNY werdykt producenta z vc.audyt_gate (klucze gate_0..gate_6,
    // kanon 7/7 jak renderAnalizaAudyt), a NIE vc.audyt_log[last].gates z kluczami 'gateN_rezim'
    // (te ostatnie to wyłącznie konfiguracja crs.gates, nie wynik — stąd dawne stałe "0/10 PENDING").
    const aud = vc.audyt_gate || {};
    // Fallback dla starszych wpisów: vc.audyt_log[last].gates (zagnieżdżony), jeśli audyt_gate pusty.
    const audytLog = (vc.audyt_log && vc.audyt_log.length) ? vc.audyt_log[vc.audyt_log.length-1] : null;
    const wynikiLegacy = (audytLog && audytLog.gates) || {};
    const maData = (Object.keys(aud).length > 0) || (Object.keys(wynikiLegacy).length > 0);

    let liczbaPass = 0, passTotal = 0;

    const cards = GATES_DEFS.map(g => {
      const cfg = gates[g.k];                          // g.k = lookup KONFIGURACJI (poprawny)
      const enabled = (cfg === false || cfg === 'OFF') ? false : true;
      // raw = WYNIK z przestrzeni producenta (gate_0..gate_6); bramki 7–9 nie mają src.
      const raw = g.src ? (aud[g.src] != null ? aud[g.src] : wynikiLegacy[g.src]) : undefined;
      let status;
      if(!enabled)            status = 'OFF';
      else if(!g.src)         status = 'POMINIĘTA';    // producent nie dostarcza bramek 7–9
      else if(raw == null)    status = 'PENDING';      // audyt jeszcze nie objął tej bramki
      else                    status = __gateNorm(raw) || 'PENDING';

      // Licznik: PASS / mianownik tylko po bramkach faktycznie obecnych (gate_0..gate_6 z danymi).
      if(enabled && g.src && raw != null){
        passTotal++;
        if(status === 'PASS') liczbaPass++;
      }

      const cls = status === 'PASS' ? 'pass' : status === 'FAIL' ? 'fail'
                : status === 'OFF' ? 'off' : status === 'POMINIĘTA' ? 'off' : 'pend';
      const ic = {PASS:'✓', FAIL:'✗', OFF:'⊘', 'POMINIĘTA':'–', PENDING:'○'}[status] || '○';
      const lvl = (g.k === 'gate2_pokrycie_dowodowe' && typeof cfg === 'string') ? cfg
                : (g.k === 'gate5_zarzuty' && typeof cfg === 'string') ? cfg : null;
      const uwagi = (raw && typeof raw === 'object') ? (raw.uwagi || raw.tresc || '') : '';
      return `
        <div class="crs-gate-card crs-gate-${cls}">
          <div class="crs-gate-ic">${ic}</div>
          <div class="crs-gate-body">
            <div class="crs-gate-h">
              <div class="crs-gate-n">${g.n}</div>
              <div class="crs-gate-lab">${g.lab}</div>
              <div class="crs-gate-status">${status}${lvl?` <span class="crs-gate-lvl">${lvl}</span>`:''}</div>
            </div>
            <div class="crs-gate-opis">${g.opis}</div>
            ${uwagi ? `<div class="crs-gate-uwagi">${esc(String(uwagi).slice(0,300))}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');

    // Mianownik = liczba bramek rdzeniowych (0–6) faktycznie obecnych w audycie; bramki 7–9 = nie wykonane.
    const summaryStat = !maData
      ? '<span class="crs-audit-none">Brak audytu dla tej sprawy</span>'
      : `<strong>${liczbaPass}/${passTotal}</strong> bramek rdzeniowych PASS · bramki 7–9 nie wykonane`;

    host.innerHTML = `
      <div class="crs-audit-summary">
        <div class="crs-audit-summary-h">Raport audytu DanacoGate (Custos qualitatis) — bramki rdzeniowe 0–6</div>
        <div class="crs-audit-summary-stat">
          ${summaryStat}
          ${maData && audytLog ? `· ostatni audyt: ${new Date(audytLog.data || Date.now()).toLocaleDateString('pl-PL')}` : ''}
        </div>
      </div>
      <div class="crs-audit-grid">${cards}</div>
    `;
  }
  (function hookAuditGates(){
    if(typeof window.switchCaseTab !== 'function'){ setTimeout(hookAuditGates, 300); return; }
    if(window.switchCaseTab.__crsAuditHooked) return;
    const _orig = window.switchCaseTab;
    window.switchCaseTab = function(tabId){
      const r = _orig.apply(this, arguments);
      try { if(tabId === 'audyt') setTimeout(injectAuditGates, 200); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:3874'); }
      return r;
    };
    window.switchCaseTab.__crsAuditHooked = true;
  })();

  // ═════════════════════════════════════════════════════════════
  //  FAZA 4.11 — AUTO-TRYB EMERGENCY gdy termin <48h
  // ═════════════════════════════════════════════════════════════
  // Detekcja najbliższego terminu z __zbierzWszystkieTerminy.
  // Jeśli <48h → banner ostrzegawczy z opcją auto-przełączenia w tryb EMERGENCY.
  function checkEmergencyMode(){
    const crs = getCRSConfig();
    const pk = crs.punkty_kontrolne || {};
    if(pk.powiadom_termin_lt48h === false) return;  // user wyłączył

    const terms = (typeof window.__zbierzWszystkieTerminy === 'function')
                  ? window.__zbierzWszystkieTerminy()
                  : [];
    if(!terms.length) return;

    const teraz = Date.now();
    const granica48h = teraz + 48 * 3600 * 1000;
    const krytyczne = terms.filter(t => {
      const ts = new Date(t.date).getTime();
      return ts >= teraz && ts <= granica48h;
    });
    if(!krytyczne.length){
      // usuń banner jeśli wisi
      const b = document.getElementById('__crs-emergency-banner');
      if(b) b.remove();
      return;
    }

    // Pokaż banner (raz na sesję, dopóki user nie zamknie)
    if(document.getElementById('__crs-emergency-banner')) return;
    const trybAkt = (crs.tryb_pracy || 'STANDARD');
    if(trybAkt === 'EMERGENCY') return;  // już aktywny

    const najpilniejszy = krytyczne.sort((a,b) => new Date(a.date) - new Date(b.date))[0];
    const godz = Math.ceil((new Date(najpilniejszy.date) - teraz) / 3600000);

    // Przypomnienie przekazywane modelowi (dymek czatu na żywo) — wyskakujący
    // baner wycofany decyzją Operatora (2026-07-15); zostaje wyłącznie jako
    // awaryjny fallback, gdy moduł czatu nie jest załadowany.
    if(typeof window.__danacoCzatPrzypomnienie === 'function'){
      window.__danacoCzatPrzypomnienie({
        klucz: 'termin-emergency:' + (najpilniejszy.sygnatura || '') + ':' + najpilniejszy.date,
        dane: {
          rodzaj: 'najpilniejszy termin — rekomendacja trybu EMERGENCY (SKILL.md §10)',
          za_godzin: godz,
          termin: najpilniejszy.nazwa || najpilniejszy.label || '—',
          sygnatura: najpilniejszy.sygnatura || '',
          data: window.__danacoData.sformatujZCzasem(najpilniejszy.date),
          kontekst: 'Tryb EMERGENCY: fast-path pipeline (Brief → Proc → Compas → Ratio → Draft → Audyt Bramki 0-4), Bramki 5-6 opcjonalne.'
        },
        awaryjny: 'Termin za ' + godz + 'h: ' + (najpilniejszy.nazwa || najpilniejszy.label || '—')
          + (najpilniejszy.sygnatura ? ' · ' + najpilniejszy.sygnatura : '')
          + ' · ' + window.__danacoData.sformatujZCzasem(najpilniejszy.date)
          + '. Rozważ tryb EMERGENCY (SKILL.md §10).',
        akcje: [{ etykieta: 'Przełącz w EMERGENCY', polecenie: 'emergency' }]
      });
      return;
    }

    const banner = document.createElement('div');
    banner.id = '__crs-emergency-banner';
    banner.className = 'crs-emergency-banner';
    banner.innerHTML = `
      <div class="crs-emerg-ic">⚠</div>
      <div class="crs-emerg-body">
        <div class="crs-emerg-h">Termin za ${godz}h — rekomendowany tryb EMERGENCY (SKILL.md §10)</div>
        <div class="crs-emerg-txt">
          Najpilniejszy termin: <strong>${esc(najpilniejszy.nazwa || najpilniejszy.label || '—')}</strong> · ${esc(najpilniejszy.sygnatura || '')} · ${window.__danacoData.sformatujZCzasem(najpilniejszy.date)}
        </div>
        <div class="crs-emerg-txt">Tryb EMERGENCY: fast-path pipeline (Brief → Proc → Compas → Ratio → Draft → Audyt Bramki 0-4), Bramki 5-6 opcjonalne.</div>
      </div>
      <div class="crs-emerg-acts">
        <button class="btn gold sm" id="__crs-emerg-on">Przełącz w EMERGENCY</button>
        <button class="btn ghost sm" onclick="document.getElementById('__crs-emergency-banner').remove()">Później</button>
      </div>
    `;
    document.body.appendChild(banner);
    document.getElementById('__crs-emerg-on').addEventListener('click', async () => {
      const r = await fetch(API + '/api/settings', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ crs: { tryb_pracy: 'EMERGENCY' } })
      });
      if(r.ok){
        const j = await r.json();
        window.__DANACO_SETTINGS = j.settings;
        toast('Tryb EMERGENCY aktywny — Bramki 5-6 zostają opcjonalne', 'ok');
        banner.remove();
      }
    });
  }
  // Sprawdzaj co 5 minut + przy starcie po załadowaniu vault
  setTimeout(checkEmergencyMode, 8000);
  setInterval(checkEmergencyMode, 5 * 60 * 1000);

  // ── Style dla wszystkich FAZ 3.8-4.11 ──
  (function injectCRSPhaseStyles(){
    if(document.getElementById('crs-phase-styles')) return;
    const s = document.createElement('style');
    s.id = 'crs-phase-styles';
    s.textContent = `
      /* FAZA 3.8 — missing data banner */
      .crs-missing-banner{
        display:flex; gap:14px; padding:14px 18px; margin-bottom:18px;
        background:rgba(138,104,32,0.08); border:1px solid rgba(138,104,32,0.30);
        border-left:3px solid var(--amber); border-radius:var(--dn-r-sm);
      }
      .crs-missing-ic{display:inline-flex;align-items:center; color:var(--amber); flex-shrink:0}
      .crs-missing-body{flex:1}
      .crs-missing-h{font:600 var(--dn-fs-base) Inter,system-ui; color:var(--amber); margin-bottom:4px}
      .crs-missing-txt{font:400 var(--dn-fs-sm) Inter,system-ui; color:var(--text-2); margin-bottom:6px}
      .crs-missing-deps{display:flex; flex-wrap:wrap; gap:6px}
      .crs-missing-link{
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-xl);
        padding:3px 10px; font:600 var(--dn-fs-xs) Inter,system-ui; color:var(--text-2); cursor:pointer;
      }
      .crs-missing-link:hover{background:var(--gold-ghost); border-color:var(--gold); color:var(--gold-dark)}
      /* Wariant: etap rozpoczęty, dane niekompletne (mniej alarmujący niż całkowity brak) */
      .crs-missing-banner-warn{background:rgba(138,104,32,0.05); border-style:dashed}
      .crs-audit-none{color:var(--text-3); font-style:italic}

      /* FAZA 4.9 — Pismo workflow */
      .crs-pismo-workflow{
        margin:18px 0; padding:20px 24px; background:var(--card);
        border:1px solid var(--border); border-radius:var(--dn-r-md); border-left:4px solid var(--gold);
      }
      .crs-pismo-title{font:600 var(--dn-fs-sm) Inter,system-ui; color:var(--gold-dark); text-transform:uppercase; letter-spacing:1.5px; margin-bottom:14px}
      .crs-pismo-steps{display:flex; flex-direction:column; gap:12px}
      .crs-pismo-step{display:flex; gap:14px; align-items:flex-start; padding:12px 14px; border-radius:var(--dn-r-sm); border:1px solid var(--border-subtle)}
      .crs-pismo-step-num{
        width:32px; height:32px; flex-shrink:0; border-radius:50%;
        display:flex; align-items:center; justify-content:center;
        font:700 var(--dn-fs-base) Inter,system-ui; background:var(--surface); color:var(--text-3);
      }
      .crs-pismo-ok{background:rgba(74,122,96,0.06); border-color:rgba(74,122,96,0.30)}
      .crs-pismo-ok .crs-pismo-step-num{background:var(--green); color:#fff}
      .crs-pismo-prog{background:rgba(138,104,32,0.06); border-color:rgba(138,104,32,0.30)}
      .crs-pismo-prog .crs-pismo-step-num{background:var(--amber); color:#fff}
      .crs-pismo-awaiting{background:rgba(160,64,64,0.06); border-color:rgba(160,64,64,0.30)}
      .crs-pismo-awaiting .crs-pismo-step-num{background:var(--red); color:#fff}
      .crs-pismo-ready{background:var(--gold-ghost); border-color:var(--gold)}
      .crs-pismo-ready .crs-pismo-step-num{background:var(--gold); color:#fff}
      .crs-pismo-blocked{opacity:0.55}
      .crs-pismo-step-body{flex:1}
      .crs-pismo-step-lab{font:600 var(--dn-fs-base) Inter,system-ui; color:var(--text); margin-bottom:6px}
      .crs-pismo-step-action{display:flex; gap:8px; align-items:center; flex-wrap:wrap; font:400 var(--dn-fs-sm) Inter,system-ui; color:var(--text-2)}
      .crs-pismo-step-action .crs-pismo-ok{background:none; padding:0; border:none; color:var(--green); font-weight:600}
      .crs-pismo-step-action .crs-pismo-warn{color:var(--amber); font-weight:600}
      .crs-pismo-step-action .crs-pismo-pend{color:var(--text-4); font-style:italic}

      /* FAZA 4.10 — Audit gates */
      .crs-audit-summary{
        display:flex; justify-content:space-between; align-items:center; padding:14px 20px;
        background:var(--gold-ghost); border-radius:var(--dn-r-sm); margin-bottom:16px; flex-wrap:wrap; gap:10px;
      }
      .crs-audit-summary-h{font:600 var(--dn-fs-base) Inter,system-ui; color:var(--gold-dark)}
      .crs-audit-summary-stat{font:400 var(--dn-fs-base) Inter,system-ui; color:var(--text-2)}
      .crs-audit-summary-stat strong{font:700 var(--dn-fs-lg) JetBrains Mono,monospace; color:var(--gold-dark)}
      .crs-audit-grid{display:grid; grid-template-columns:repeat(auto-fill,minmax(340px,1fr)); gap:12px}
      .crs-gate-card{
        display:flex; gap:14px; padding:14px 16px; background:var(--card);
        border:1px solid var(--border); border-radius:var(--dn-r-md); border-left:4px solid var(--text-4);
      }
      .crs-gate-pass{border-left-color:var(--green)}
      .crs-gate-fail{border-left-color:var(--red)}
      .crs-gate-off{border-left-color:var(--text-4); opacity:0.55}
      .crs-gate-pend{border-left-color:var(--amber)}
      .crs-gate-ic{font:700 var(--dn-fs-xl) JetBrains Mono,monospace; flex-shrink:0; line-height:1}
      .crs-gate-pass .crs-gate-ic{color:var(--green)}
      .crs-gate-fail .crs-gate-ic{color:var(--red)}
      .crs-gate-off .crs-gate-ic{color:var(--text-4)}
      .crs-gate-pend .crs-gate-ic{color:var(--amber)}
      .crs-gate-body{flex:1}
      .crs-gate-h{display:flex; gap:10px; align-items:baseline; margin-bottom:4px; flex-wrap:wrap}
      .crs-gate-n{font:700 var(--dn-fs-xs) JetBrains Mono,monospace; color:var(--gold-dark); text-transform:uppercase}
      .crs-gate-lab{font:600 var(--dn-fs-base) Inter,system-ui; color:var(--text); flex:1; min-width:140px}
      .crs-gate-status{font:700 var(--dn-fs-xs) JetBrains Mono,monospace; color:var(--text-3); text-transform:uppercase; letter-spacing:1px}
      .crs-gate-pass .crs-gate-status{color:var(--green)}
      .crs-gate-fail .crs-gate-status{color:var(--red)}
      .crs-gate-lvl{background:rgba(0,0,0,0.06); padding:1px 6px; border-radius:var(--dn-r-xs); font:600 var(--dn-fs-xs) JetBrains Mono,monospace}
      .crs-gate-opis{font:400 var(--dn-fs-sm)/1.5 Inter,system-ui; color:var(--text-3)}
      .crs-gate-uwagi{margin-top:8px; padding:6px 10px; background:var(--surface); border-radius:var(--dn-r-xs); font:400 var(--dn-fs-xs)/1.4 Inter,system-ui; color:var(--text-2); border-left:2px solid var(--gold)}

      /* FAZA 4.11 — Emergency banner */
      .crs-emergency-banner{
        position:fixed; bottom:24px; right:24px; max-width:460px; z-index:calc(var(--dn-warstwa-powiadomienie) + 3);
        display:flex; gap:14px; padding:18px 20px; background:var(--card);
        border:1px solid var(--red); border-left:4px solid var(--red); border-radius:var(--dn-r-md);
        box-shadow:0 20px 60px rgba(160,64,64,0.30); animation: crsEmergSlide 0.3s ease;
      }
      @keyframes crsEmergSlide{from{transform:translateY(20px);opacity:0}to{transform:translateY(0);opacity:1}}
      .crs-emerg-ic{font-size:var(--dn-fs-2xl); color:var(--red); flex-shrink:0; line-height:1}
      .crs-emerg-body{flex:1; min-width:0}
      .crs-emerg-h{font:600 var(--dn-fs-base) Inter,system-ui; color:var(--red); margin-bottom:6px}
      .crs-emerg-txt{font:400 var(--dn-fs-sm)/1.5 Inter,system-ui; color:var(--text-2); margin-bottom:4px}
      .crs-emerg-acts{display:flex; gap:8px; flex-direction:column; flex-shrink:0; align-self:center}
    `;
    document.head.appendChild(s);
  })();

  // ═════════════════════════════════════════════════════════════
  //  ARTEFAKTY CLAUDE — 2-tab UI + eksport DOCX/PDF/Drukuj
  //  ─────────────────────────────────────────────────────────────
  //  Sekcje #mapa, #karta, #analiza dostają:
  //    [Widok strukturyzowany]   [Artefakty Claude (N)]
  //    + pasek eksportu: DOCX  PDF  Drukuj
  //  Storage: SPRAWY_DIR/<sprawa>/_claude/<agent>/v_N_TS.{md,json,docx}
  //  Endpointy: /api/case/{id}/artefakt(y), artefakt-file, artefakt-pdf
  // ═════════════════════════════════════════════════════════════

  // Konfiguracja: dla każdej sekcji per-case z 2-tab UI — agent_key + label
  // Mapowanie sekcji per-sprawa → konfiguracja artefaktów Claude.
  // `kategoria` = klucz folderu w _claude/ (zgodny z YAML frontmatter szablonów).
  // `szablon` = slug pliku .md w katalogu szablony/.
  // `is_file_panel` = sekcja typu „lista plików" (akta/lex/pisma — manualny upload).
  // Mapowanie sekcji per-sprawa → konfiguracja artefaktów Claude.
  // `kategoria` = klucz folderu w _claude/ (zgodny z YAML frontmatter szablonów).
  // `szablon` = slug pliku .md w katalogu szablony/.
  // `agent_key` + `preset_label` = kompatybilność wsteczna dla starszego kodu.
  const SECTION_ARTEFAKTY_MAP = {
    'mapa':         { kategoria:'mapa',     szablon:'mapa_sprawy',        title_pl:'Mapa sprawy',         ic:'', opis:'Bootstrap akt + inwentaryzacja (Agent-1) — 14 sekcji 1:1 z silnikiem.', agent_key:'agent-1-mapa',  preset_label:'Agent-1 Mapa sprawy' },
    'karta':        { kategoria:'karta',    szablon:'karta_kontrolna',    title_pl:'Karta kontrolna',     ic:'', opis:'Metadane + relacja dokument↔załącznik (Agent-1) — 6 sekcji.', agent_key:'agent-1-karta', preset_label:'Agent-1 Karta kontrolna teczki' },
    'analiza':      { kategoria:'analiza',  szablon:'analiza_prawna',     title_pl:'Analiza prawna',      ic:'',  opis:'Kompleksowa analiza (agenci 2–6 + Orchestrator) — 7 sekcji.', agent_key:'agent-3-lex', preset_label:'Analiza prawna (Agenci 2–6 + Orchestrator)' },
    'memorandum':   { kategoria:'dossier',  szablon:'memorandum_dossier', title_pl:'Memorandum / Dossier sprawy', ic:'', opis:'Memorandum na rozprawę — 10 sekcji syntetyzujących Mapę + Kartę + Analizę.', agent_key:'agent-0-dossier', preset_label:'Dossier sprawy (Memorandum)' },
    'pisma-sprawy': { kategoria:'pismo',    szablon:'pismo_procesowe',    title_pl:'Pisma procesowe',     ic:'',  opis:'Pełne pisma procesowe (Agent-7 brief → Agent-8 → Agent-9 audyt).', agent_key:'agent-8-redaktor', preset_label:'Pismo procesowe (Agent-7 → 8 → 9)' },
  };

  // ── API helpers — artefakty ──────────────────────────────────
  async function apiListArtefakty(caseId){
    if(!LIVE) return [];
    try {
      const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/artefakty', {cache:'no-store'});
      if(!r.ok) return [];
      const j = await r.json();
      return j.artefakty || [];
    } catch(e){ return []; }
  }
  async function apiSaveArtefakt(caseId, agentKey, mdContent, presetLabel, title){
    if(!LIVE){ toast('Tryb DEMO — brak zapisu', 'warn'); return null; }
    try {
      const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/artefakt', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          agent_key: agentKey,
          md_content: mdContent,
          preset_label: presetLabel,
          title: title,
        }),
      });
      if(!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      return j.artefakt;
    } catch(e){ toast('Błąd zapisu artefaktu: ' + e.message, 'warn'); return null; }
  }
  async function apiDeleteArtefakt(caseId, plikRel, artTyp, artWersja){
    if(!LIVE) return false;
    try {
      let url;
      if(plikRel){
        url = API + '/api/case/' + encodeURIComponent(caseId) + '/artefakt?p=' + encodeURIComponent(plikRel);
      } else if(artTyp){
        url = API + '/api/case/' + encodeURIComponent(caseId) + '/artefakt?typ=' + encodeURIComponent(artTyp) + (artWersja != null && artWersja !== '' ? '&wersja=' + encodeURIComponent(String(artWersja)) : '');
      } else {
        return false;
      }
      const r = await fetch(url, {method: 'DELETE'});
      return r.ok;
    } catch(e){ return false; }
  }
  // Upload artefaktu (PDF/DOCX/MD) — raw binary POST bez base64 i JSON.
  // Wspiera duże pliki (kilkaset MB) bez OOM w btoa()/JSON.stringify.
  // Metadane w nagłówkach (URL-encoded żeby obsłużyć polskie znaki).
  async function apiUploadArtefakt(caseId, file, agentKey){
    if(!LIVE){ toast('Tryb DEMO — brak uploadu', 'warn'); return null; }
    try {
      const sizeMB = (file.size / (1024*1024)).toFixed(1);
      if(file.size > 200 * 1024 * 1024){
        throw new Error('Plik za duży (' + sizeMB + ' MB). Maks 200 MB.');
      }
      const title = file.name.replace(/\.[^.]+$/, '');
      // Wyślij plik jako body — bez wrappera JSON, bez base64. Przeglądarka strumieniuje
      // ciało żądania, więc 50+ MB PDF idą bez memory blow-up.
      const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/artefakt-upload-raw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Filename':     encodeURIComponent(file.name),
          'X-Agent-Key':    agentKey || '',
          'X-Preset-Label': encodeURIComponent('Upload ręczny: ' + file.name),
          'X-Title':        encodeURIComponent(title),
        },
        body: file, // surowe bajty — Blob/File jako body
      });
      if(!r.ok){
        const txt = await r.text().catch(()=>'(brak treści)');
        throw new Error('HTTP ' + r.status + ': ' + txt);
      }
      return await r.json();
    } catch(e){ toast('Błąd uploadu: ' + e.message, 'warn'); return null; }
  }
  // Globalna funkcja: uruchamia file picker, uploaduje plik, importuje sekcje do vault.
  window.__crsUploadArtefakt = async function(sectionId, agentKey){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    // File picker — akceptuje DOCX, MD, MARKDOWN, TXT
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.docx,.md,.markdown,.txt';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = async () => {
      const file = input.files && input.files[0];
      input.remove();
      if(!file) return;
      toast('Przetwarzam ' + file.name + '...', 'ok');
      const res = await apiUploadArtefakt(c.id, file, agentKey);
      if(!res || res.status !== 'ok'){ return; }
      const sekcjeKeys = res.sekcje_klucze || [];
      toast(`✓ Zapisano artefakt v${res.artefakt && res.artefakt.wersja} — wykryto ${sekcjeKeys.length} sekcji (agent: ${res.agent_key_used})`, 'ok');
      // Spróbuj zaimportować sekcje do vault.cases[].* (jeśli applyParsedToCase dostępne)
      if(typeof window.__crsApplyParsedToCase === 'function'){
        const parsed = { sections: res.sekcje || {} };
        try {
          await window.__crsApplyParsedToCase(c.id, parsed, res.md_extracted || '');
          toast('✓ Sekcje zaimportowane do widoku strukturyzowanego', 'ok');
        } catch(e){
          console.warn('[upload] applyParsedToCase fail', e);
        }
      }
      // Zachowaj surowe MD per sekcję do fallback render-u
      await __zapiszSekcjeMdDoVault(c.id, sectionId, res.sekcje || {});
      // Odśwież widok
      await reloadVault();
      if(typeof window.crmRenderMapa === 'function' && sectionId === 'mapa') window.crmRenderMapa();
      if(typeof window.crmRenderKarta === 'function' && sectionId === 'karta') window.crmRenderKarta();
      if(typeof window.crmRenderAnaliza === 'function' && sectionId === 'analiza'){
        // Auto-przełącz sub-tab na właściwego agenta (na podstawie agent_key_used)
        const sub = __agentKeyToSubTab(res.agent_key_used);
        if(sub && typeof window.switchAnalizaTab === 'function'){
          window.switchAnalizaTab(sub);
        } else {
          window.crmRenderAnaliza();
        }
      }
      // Odśwież listę artefaktów
      renderArtefaktyList(sectionId);
      refreshArtCount(sectionId);
    };
    input.click();
  };
  // Otwiera modal na zakładce "Wklej wynik" z presetem dopasowanym do agentKey/sectionId
  window.__crsWklejWynik = function(sectionId, agentKey){
    const presetKey = agentKey || KOMPONENT_TO_PRESET[sectionId] || 'pelny';
    window.openProtokolExport(presetKey, '', 'wynik');
  };

  // Mapowanie agent_key → sub-tab w sekcji Analiza prawna
  function __agentKeyToSubTab(agentKey){
    return ({
      'agent-2-dekonstrukcja':        'dekonstrukcja',
      'agent-3-lex':                  'lex',
      'agent-4-subsumpcja-klasyczna': 'klasyczna',
      'agent-5-subsumpcja-kreatywna': 'kreatywna',
      'agent-6-contra':               'contra',
      'agent-7-brief':                'brief',
      'agent-8-redaktor':             'redaktor',
      'agent-9-audyt':                'audyt',
      'agent-0-orchestrator':         'audyt',  // synteza Agent-0 też pokazujemy w 10 · Audyt+Synteza
    })[agentKey] || null;
  }
  // Zapisz surowy MD per sekcja do vault.cases[].mapa_sekcje_md (fallback rendering gdy brak struktur danych)
  async function __zapiszSekcjeMdDoVault(caseId, sectionId, sekcje){
    const field = sectionId === 'mapa' ? 'mapa_sekcje_md'
                : sectionId === 'karta' ? 'karta_sekcje_md'
                : sectionId === 'analiza' ? 'analiza_sekcje_md'
                : null;
    if(!field) return;
    // Filtruj _RAW (nie jest sekcja Claude tylko fallback parsera)
    const filtered = {};
    Object.entries(sekcje).forEach(([k,v]) => { if(k !== '_RAW') filtered[k] = v; });
    if(!Object.keys(filtered).length) return;
    const patch = {}; patch[field] = filtered;
    try {
      await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/merge', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(patch),
      });
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-protokol.js:4267'); }
  }
  function artefakt_file_url(caseId, plikRel){
    return API + '/api/case/' + encodeURIComponent(caseId) + '/artefakt-file?p=' + encodeURIComponent(plikRel);
  }
  function artefakt_pdf_url(caseId, plikRel){
    return API + '/api/case/' + encodeURIComponent(caseId) + '/artefakt-pdf?p=' + encodeURIComponent(plikRel);
  }
  function canvas_file_url(caseId, fname){
    return API + '/api/case/' + encodeURIComponent(caseId) + '/canvas-file?f=' + encodeURIComponent(fname);
  }
  function _sciezka_filename(sciezka){
    if(!sciezka) return '';
    return sciezka.replace(/\\/g,'/').split('/').pop();
  }

  // ── Render 2-tab UI w danej sekcji ──────────────────────────
  // Wstrzykuje przełącznik tabów + kontener artefaktów na górze sekcji.
  // ZDEPRECJONOWANE od konsolidacji #41 — sekcje pokazują listę plików bezpośrednio
  // przez crmRenderArtefactList. Funkcja zostaje (no-op) + usuwa pozostałe 2-tab UI.
  function injectArtefaktyTabs(sectionId){
    // Cleanup pozostałości z cache: usuń pasek 2-tab + opakowanie wrapper
    try {
      const sec = document.getElementById(sectionId);
      if(sec){
        const bar = sec.querySelector('.crs-art-tabs-bar');
        if(bar) bar.remove();
        const wrap = sec.querySelector('.crs-strukturyzowany-content');
        if(wrap){
          // Wyciągnij dzieci wrappera z powrotem do sekcji
          while(wrap.firstChild) sec.insertBefore(wrap.firstChild, wrap);
          wrap.remove();
        }
        const listView = sec.querySelector('.crs-art-list-view');
        if(listView) listView.remove();
      }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-protokol.js:4303'); }
    return;
  }
  function __legacyInjectArtefaktyTabs(sectionId){
    const cfg = SECTION_ARTEFAKTY_MAP[sectionId];
    if(!cfg) return;
    const sec = document.getElementById(sectionId);
    if(!sec) return;
    // Idempotent — sprawdź czy już jest
    if(sec.querySelector('.crs-art-tabs-bar')) return;

    // 1) Owiń całą bieżącą treść sekcji w wrapper .crs-strukturyzowany-content
    const wrap = document.createElement('div');
    wrap.className = 'crs-strukturyzowany-content';
    wrap.dataset.role = 'strukturyzowany';
    while(sec.firstChild){
      wrap.appendChild(sec.firstChild);
    }

    // 2) Zbuduj 2-tab przełącznik + pasek eksportu
    const tabsBar = document.createElement('div');
    tabsBar.className = 'crs-art-tabs-bar';
    tabsBar.innerHTML = `
      <div class="crs-art-tabs">
        <button class="crs-art-tab active" data-art-tab="struktur">Widok strukturyzowany</button>
        <button class="crs-art-tab" data-art-tab="artefakty">Artefakty Claude <span class="crs-art-count" id="crs-art-cnt-${sectionId}">0</span></button>
      </div>
      <div class="crs-art-export">
        <button class="btn gold sm" data-art-act="paste" title="Wklej odpowiedź Claude Desktop — aplikacja przetworzy tekst i zaimportuje sekcje">Wklej wynik</button>
        <button class="btn ghost sm" data-art-act="upload" title="Wgraj plik DOCX/MD z dysku (alternatywa dla wklejania tekstu)" style="font-size:var(--dn-fs-xs)">Wgraj plik</button>
        <button class="btn ghost sm" data-art-act="export-docx" title="Eksport bieżącego widoku do DOCX (przez silnik aplikacji)" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>DOCX</button>
        <button class="btn ghost sm" data-art-act="export-pdf" title="Eksport do PDF (przez przeglądarkę → Drukuj → Zapisz jako PDF)">PDF</button>
        <button class="btn ghost sm" data-art-act="print" title="Drukuj bieżący widok">Drukuj</button>
      </div>
    `;

    // 3) Kontener dla widoku artefaktów (ukryty domyślnie)
    const artView = document.createElement('div');
    artView.className = 'crs-art-list-view';
    artView.dataset.role = 'artefakty';
    artView.style.display = 'none';
    artView.innerHTML = '<div style="padding:32px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Ładowanie artefaktów…</div>';

    // 4) Dodaj do sekcji w odpowiedniej kolejności
    sec.appendChild(tabsBar);
    sec.appendChild(wrap);
    sec.appendChild(artView);

    // 5) Bind tabs
    tabsBar.querySelectorAll('[data-art-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.artTab;
        tabsBar.querySelectorAll('[data-art-tab]').forEach(b => b.classList.toggle('active', b === btn));
        wrap.style.display    = (t === 'struktur') ? '' : 'none';
        artView.style.display = (t === 'artefakty') ? '' : 'none';
        if(t === 'artefakty') renderArtefaktyList(sectionId);
      });
    });

    // 6) Bind eksport + upload
    tabsBar.querySelectorAll('[data-art-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.artAct;
        if(act === 'print') doPrint(sec, cfg.title_pl);
        if(act === 'export-docx') exportSekcjaDocx(sectionId, cfg);
        if(act === 'export-pdf') exportSekcjaPdf(sectionId, cfg);
        if(act === 'paste') window.__crsWklejWynik(sectionId, cfg.agent_key);
        if(act === 'upload') window.__crsUploadArtefakt(sectionId, cfg.agent_key);
      });
    });

    // 7) Odśwież licznik
    refreshArtCount(sectionId);
  }

  // ── Render listy artefaktów ─────────────────────────────────
  async function renderArtefaktyList(sectionId){
    const cfg = SECTION_ARTEFAKTY_MAP[sectionId];
    const sec = document.getElementById(sectionId);
    const c = getCurrentCase();
    if(!sec || !cfg || !c) return;
    const target = sec.querySelector('.crs-art-list-view');
    if(!target) return;
    target.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-4)">Ładowanie…</div>';
    const all = await apiListArtefakty(c.id);
    // Filtruj tylko dla danego agenta (dla Analizy pokazujemy WSZYSTKICH agentów 2-9 + 0 — szablony 03-10).
    // To realizuje konsolidację artefaktów — całość analizy w jednej sekcji.
    let filtered;
    if(sectionId === 'analiza'){
      // FIX: tylko agent-0-orchestrator (synteza) — agent-0-dossier (Memorandum) musi
      // pozostać wyłącznie w sekcji Memorandum, dlatego nie łapiemy całego prefiksu agent-0.
      filtered = all.filter(a => {
        const ag = a.agent || '';
        if(ag === 'agent-0-orchestrator') return true;
        // Analiza prawna = TYLKO Dekonstrukcja/LEX/Subsumpcja/Contra (agent-2..6) + Synteza (agent-0-orchestrator).
        // Pisma procesowe (agent-7-brief, agent-8-redaktor) mają osobną sekcję.
        // Audyt bramek 0–9 (danaco-gate) ma osobną sekcję.
        // Memorandum (agent-0-dossier) ma osobną sekcję.
        return /^(agent-2|agent-3|agent-4|agent-5|agent-6)/.test(ag);
      });
    } else {
      filtered = all.filter(a => a.agent === cfg.agent_key);
    }
    if(!filtered.length){
      target.innerHTML = `
        <div class="crs-art-empty">
          <div class="crs-art-empty-ic"></div>
          <div class="crs-art-empty-title">Brak artefaktów Claude dla tej sekcji</div>
          <div class="crs-art-empty-desc">Skopiuj prompt przyciskiem poniżej, wklej do Claude Desktop, a po uzyskaniu odpowiedzi kliknij „Wklej wynik".</div>
          <div class="crs-art-empty-acts">
            <button class="btn gold sm" onclick="openProtokolExport('${esc(cfg.agent_key)}')">Kopiuj prompt · ${esc(cfg.preset_label)}</button>
            <button class="btn ghost sm" onclick="window.__crsWklejWynik('${esc(sectionId)}','${esc(cfg.agent_key)}')">Wklej wynik Claude</button>
            ${sectionId === 'analiza' ? `
              <button class="btn ghost sm" onclick="openProtokolExport('agent-2-dekonstrukcja')">Danaco Diagnostic · Dekonstrukcja</button>
              <button class="btn ghost sm" onclick="openProtokolExport('agent-3-lex')">Danaco Lex · LEX</button>
              <button class="btn ghost sm" onclick="openProtokolExport('agent-5-subsumpcja-kreatywna')">Danaco Flow · Kreatywna</button>
              <button class="btn ghost sm" onclick="openProtokolExport('agent-6-contra')">Danaco Contra</button>
            ` : ''}
          </div>
        </div>
      `;
      return;
    }
    target.innerHTML = `
      <div class="crs-art-list">${filtered.map(a => renderArtRow(c.id, a)).join('')}</div>
    `;
    // Bind row actions
    target.querySelectorAll('[data-art-row]').forEach(row => {
      const aid = row.dataset.artRow;
      const art = filtered.find(x => x.id === aid);
      if(!art) return;
      row.querySelectorAll('[data-art-rowact]').forEach(btn => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.artRowact;
          if(act === 'preview-md') previewArtefaktMd(c.id, art);
          if(act === 'download-docx') window.open(artefakt_file_url(c.id, art.plik_docx), '_blank', 'noopener');
          if(act === 'download-md') window.open(artefakt_file_url(c.id, art.plik_md), '_blank', 'noopener');
          if(act === 'pdf-ready') window.open(artefakt_file_url(c.id, art.plik_pdf), '_blank', 'noopener');
          if(act === 'pdf-via-server') window.open(artefakt_pdf_url(c.id, art.plik_docx), '_blank', 'noopener');
          if(act === 'delete') deleteArtRow(c.id, art);
        });
      });
    });
  }

  function renderArtRow(caseId, a){
    const d = a.data_utworzenia ? window.__danacoData.sformatujZCzasem(a.data_utworzenia) : '—';
    const sekcjeBadge = (a.sekcje_klucze || []).slice(0,4).map(s => `<span class="crs-art-sek">${esc(s)}</span>`).join('');
    const sekcjeMore = (a.sekcje_klucze || []).length > 4 ? ` <span class="crs-art-sek-more">+${a.sekcje_klucze.length - 4}</span>` : '';
    return `
      <div class="crs-art-row" data-art-row="${esc(a.id)}">
        <div class="crs-art-head">
          <div class="crs-art-ver">v${a.wersja}</div>
          <div class="crs-art-main">
            <div class="crs-art-title">${esc(a.title || a.preset_label || a.agent)}</div>
            <div class="crs-art-meta">
              <span>${esc(a.preset_label || a.agent)}</span>
              <span>·</span>
              <span>${esc(d)}</span>
              ${a.rozmiar_md_zn ? `<span>·</span><span>${a.rozmiar_md_zn.toLocaleString('pl-PL')} zn MD</span>` : ''}
            </div>
            ${(a.sekcje_klucze && a.sekcje_klucze.length) ? `<div class="crs-art-sekcje">${sekcjeBadge}${sekcjeMore}</div>` : ''}
          </div>
        </div>
        <div class="crs-art-acts">
          <button class="btn ghost sm" data-art-rowact="preview-md" title="Podgląd treści Markdown (oryginalna odpowiedź Claude)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> MD</button>
          ${a.plik_docx ? `<button class="btn ghost sm" data-art-rowact="download-docx" title="Pobierz DOCX">DOCX</button>` : ''}
          ${a.plik_pdf ? `<button class="btn ghost sm" data-art-rowact="pdf-ready" title="Pobierz gotowy PDF">PDF</button>`
            : (a.plik_docx ? `<button class="btn ghost sm" data-art-rowact="pdf-via-server" title="Konwersja DOCX→PDF (LibreOffice)">Konw. PDF</button>` : '')}
          ${a.plik_md ? `<button class="btn ghost sm" data-art-rowact="download-md" title="Pobierz MD">MD</button>` : ''}
          <button class="btn ghost sm" data-art-rowact="delete" title="Usuń artefakt (md+docx+json)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
        </div>
      </div>
    `;
  }

  async function deleteArtRow(caseId, art){
    if(!confirm(`Usunąć artefakt „${art.title}" (wersja ${art.wersja})?\n\nUsunięte zostaną pliki MD + DOCX + JSON + PDF.`)) return;
    const stem = art.plik_md || art.plik_docx || art.plik_json || art.plik_pdf;
    if(!stem){ toast('Brak ścieżki pliku artefaktu', 'warn'); return; }
    const ok = await apiDeleteArtefakt(caseId, stem, art.typ, art.wersja);
    if(ok){
      toast('Artefakt usunięty', 'ok');
      await reloadVault();
      const sec = (Object.entries(SECTION_ARTEFAKTY_MAP).find(([sid, c]) => c.agent_key === art.agent) || [])[0]
                || (art.agent && art.agent.startsWith('agent-') ? 'analiza' : null);
      if(sec){
        renderArtefaktyList(sec);
        refreshArtCount(sec);
      }
    } else { toast('Nie udało się usunąć', 'warn'); }
  }

  function previewArtefaktMd(caseId, art){
    if(!art.plik_md){ toast('Brak pliku MD', 'warn'); return; }
    fetch(artefakt_file_url(caseId, art.plik_md))
      .then(r => r.text())
      .then(text => {
        const html = `
          <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal&&window.__docsCloseModal();document.getElementById('crs-art-preview-modal')?.remove()}">
            <div class="docs-modal docs-modal-wide" id="crs-art-preview-modal">
              <div class="docs-modal-h">
                <h3>${esc(art.title || art.preset_label)}</h3>
                <button class="docs-modal-x" onclick="document.getElementById('crs-art-preview-modal').parentElement.remove()">✕</button>
              </div>
              <div class="docs-modal-sub">${esc(art.preset_label || art.agent)} · wersja ${art.wersja} · ${esc(window.__danacoData.sformatujZCzasem(art.data_utworzenia))}</div>
              <div class="docs-modal-body" style="max-height:60vh;overflow-y:auto">
                <pre class="crs-art-md">${esc(text)}</pre>
              </div>
              <div class="docs-modal-foot">
                <button class="btn ghost sm" onclick="navigator.clipboard.writeText(${JSON.stringify(text).replace(/</g,'\\u003c')}).then(()=>window.toast&&window.toast('Skopiowano','ok'))">Kopiuj MD</button>
                <button class="btn ghost sm" onclick="window.open('${artefakt_file_url(caseId, art.plik_docx)}','_blank')" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>Pobierz DOCX</button>
                <button class="btn gold sm" onclick="document.getElementById('crs-art-preview-modal').parentElement.remove()">Zamknij</button>
              </div>
            </div>
          </div>
        `;
        const host = document.createElement('div');
        host.innerHTML = html;
        document.body.appendChild(host.firstElementChild);
      });
  }

  async function refreshArtCount(sectionId){
    const cfg = SECTION_ARTEFAKTY_MAP[sectionId];
    const c = getCurrentCase();
    if(!c || !cfg) return;
    const all = await apiListArtefakty(c.id);
    const filtered = all.filter(a => window.__artMatchSection(a, sectionId, cfg));
    const cnt = document.getElementById('crs-art-cnt-' + sectionId);
    if(cnt) cnt.textContent = filtered.length;
  }

  // ── Drukowanie + eksport DOCX/PDF bieżącej sekcji ───────────
  function doPrint(sec, title){
    // Wykorzystuje istniejącą funkcję printSection (z DanacoHub.html)
    if(typeof window.printSection === 'function' && sec.id){
      try { window.printSection(sec.id); return; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:4540'); }
    }
    // Fallback: window.print() z scope CSS
    document.body.classList.add('printing-section');
    sec.classList.add('print-target');
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        sec.classList.remove('print-target');
        document.body.classList.remove('printing-section');
      }, 500);
    }, 100);
  }
  function exportSekcjaDocx(sectionId, cfg){
    // Wykorzystaj istniejącą funkcję exportDocx z DanacoHub.html
    if(typeof window.exportDocx === 'function'){
      const fname = (cfg.title_pl || sectionId).replace(/[^A-Za-z0-9._-]/g,'_');
      const c = getCurrentCase();
      const sygn = c && c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura.replace(/[^A-Za-z0-9._-]/g,'_') : (c?.folder?.slice(0,30) || 'sprawa');
      window.exportDocx(sectionId, fname + '__' + sygn);
    } else { toast('Funkcja exportDocx niedostępna', 'warn'); }
  }
  function exportSekcjaPdf(sectionId, cfg){
    // Fallback: window.print → user wybiera "Zapisz jako PDF" w dialogu drukowania
    toast('Otwiera się dialog drukowania — wybierz „Zapisz jako PDF" jako drukarkę', 'ok');
    setTimeout(() => doPrint(document.getElementById(sectionId), cfg.title_pl), 300);
  }

  // ── Hook: po przełączeniu zakładki — render listy plików (zamiast 2-tab UI) ─
  // Per konsolidacja #41: sekcje mapa/karta/analiza/memorandum/pisma-sprawy
  // pokazują od razu listę plików z inline preview (jak Akta sprawy).
  (function hookArtefaktyTabs(){
    if(typeof window.switchCaseTab !== 'function'){ setTimeout(hookArtefaktyTabs, 300); return; }
    if(window.switchCaseTab.__crsArtefaktyHooked) return;
    const _orig = window.switchCaseTab;
    window.switchCaseTab = function(tabId){
      const r = _orig.apply(this, arguments);
      try {
        if(SECTION_ARTEFAKTY_MAP[tabId]){
          setTimeout(() => {
            // Cleanup pozostałości 2-tab UI z bundle cache
            injectArtefaktyTabs(tabId);
            // Render listy plików z inline preview
            if(typeof window.crmRenderArtefactList === 'function'){
              window.crmRenderArtefactList(tabId);
            }
          }, 150);
        }
      } catch(e){ console.warn('[artefakty]', e); }
      return r;
    };
    window.switchCaseTab.__crsArtefaktyHooked = true;
  })();

  // ── Hook: import Claude → auto-zapis artefaktu ─────────────
  // Po pomyślnym imporcie (openImportModal/parser), oprócz aktualizacji vault.cases[].X,
  // zapisz też pełną odpowiedź MD jako artefakt do _claude/<agent>/.
  // Bezpieczne: opakowane w try/catch, nie blokuje istniejącego importu.
  window.__crsZapiszArtefaktPoImporcie = async function(presetKey, rawMd){
    const c = getCurrentCase();
    if(!c || !rawMd || !rawMd.trim()) return;
    const presetCfg = PRESETY[presetKey] || {};
    const presetLabel = presetCfg.lab || presetKey;
    const title = presetLabel + ' · ' + (c.sygnatura || c.folder || '');
    const art = await apiSaveArtefakt(c.id, presetKey, rawMd, presetLabel, title);
    if(art){
      toast('Artefakt zapisany: ' + presetLabel + ' v' + art.wersja, 'ok');
      // Jeśli aktualnie jesteśmy w sekcji z 2-tab UI — odśwież licznik
      Object.entries(SECTION_ARTEFAKTY_MAP).forEach(([sid, cfg]) => {
        if(cfg.agent_key === presetKey || (sid === 'analiza' && /^(agent-2|agent-3|agent-4|agent-5|agent-6)/.test(presetKey))){
          refreshArtCount(sid);
          // Jeśli widoczna jest zakładka artefakty — odśwież listę
          const sec = document.getElementById(sid);
          if(sec){
            const artView = sec.querySelector('.crs-art-list-view');
            if(artView && artView.style.display !== 'none') renderArtefaktyList(sid);
          }
        }
      });
    }
  };

  // ── Style 2-tab UI + artefakty list ────────────────────────
  (function injectArtefaktyStyles(){
    if(document.getElementById('crs-artefakty-styles')) return;
    const s = document.createElement('style');
    s.id = 'crs-artefakty-styles';
    s.textContent = `
      /* ═══ NOWE (#41): SPLIT-PANE lista wersji + inline preview ═══
         Wysokość = pełny viewport minus nagłówek/toolbar — operator widzi
         całą stronę A4 bez scrollowania. */
      .crs-art-split{
        display:grid; grid-template-columns: 280px 1fr; gap:14px;
        height: calc(100vh - 220px); min-height: 720px;
      }
      @media (max-width: 1100px){ .crs-art-split{grid-template-columns: 1fr; height:auto; min-height:auto} }
      .crs-art-list-col{
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-md);
        display:flex; flex-direction:column; overflow:hidden;
        min-height:0;   /* żeby flex:1 w środku mogło scrollować */
      }
      .crs-art-list-head{
        padding:10px 14px; background:var(--gold-ghost); border-bottom:1px solid var(--border);
        font:600 var(--dn-fs-sm) Inter,system-ui; color:var(--gold-dark);
        text-transform:uppercase; letter-spacing:0.04em;
      }
      .crs-art-list-items{flex:1; overflow-y:auto}
      .crs-art-listitem{
        padding:12px 14px; border-bottom:1px solid var(--border-subtle); cursor:pointer;
        transition: background 0.12s ease;
      }
      .crs-art-listitem:hover{background:var(--gold-ghost)}
      .crs-art-listitem.active{
        background:var(--gold-ghost); border-left:3px solid var(--gold); padding-left:11px;
      }
      .crs-art-listitem-head{display:flex; gap:8px; align-items:baseline; margin-bottom:4px}
      .crs-art-listitem-ver{
        font:700 var(--dn-fs-xs) JetBrains Mono,monospace; color:var(--gold-dark);
        background:rgba(170,135,72,0.14); padding:2px 7px; border-radius:var(--dn-r-xl);
      }
      .crs-art-listitem-title{
        font:600 var(--dn-fs-base) Inter,system-ui; color:var(--text); flex:1;
        overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
      }
      .crs-art-listitem-meta{
        font:400 var(--dn-fs-xs) Inter,system-ui; color:var(--text-3);
        display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;
      }
      .crs-art-listitem-acts{display:flex; gap:4px; flex-wrap:wrap}

      .crs-art-preview-col{
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-md);
        display:flex; flex-direction:column; overflow:hidden;
        min-height:0;   /* by flex:1 dziecka mogło wypełniać; bez tego iframe nie rośnie */
      }
      .crs-art-preview-head{
        padding:10px 14px; background:var(--gold-ghost); border-bottom:1px solid var(--border);
        display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;
        flex:0 0 auto;
      }
      .crs-art-preview-title{
        font:500 var(--dn-fs-base) Inter,system-ui; color:var(--text); overflow:hidden;
        text-overflow:ellipsis; white-space:nowrap; flex:1; min-width:0;
      }
      .crs-art-preview-iframe{
        flex:1 1 auto; border:none; background:#f5f5f5; width:100%; height:100%; min-height:0;
      }
      /* Natywny iframe PDF — najlepsza jakość, zero zależności, branding gwarantowany.
         flex:1 + min-height:0 + height:100% = wypełnia całą wysokość kolumny preview. */
      .crs-art-preview-pdf-iframe{
        flex:1 1 auto; width:100%; height:100%; border:none; background:#525659; min-height:0;
      }
      /* Kontener docx-preview — renderowany DOCX z pełnym brandingiem Danaco HUB.
         docx-preview generuje wewnątrz nas własną strukturę z dokładnymi stylami z DOCX. */
      .crs-art-preview-docx{
        flex:1 1 auto; overflow-y:auto; background:#525659;
        padding:24px 12px; min-height:0;
      }
      .crs-art-preview-docx .docx-wrapper{
        background:transparent; padding:0; margin:0 auto; display:flex; flex-direction:column;
        align-items:center; gap:16px;
      }
      .crs-art-preview-docx .docx{
        background:white;
        box-shadow:0 4px 16px rgba(0,0,0,0.30);
        margin:0;
      }

      /* Fallback MD-as-HTML — tylko gdy docx-preview niedostępne */
      .crs-art-md-content{padding:24px 32px; background:#fafafa}
      .crs-art-preview-md{
        flex:1 1 auto; overflow-y:auto; padding:24px 32px;
        background:#fafafa;
        font:400 var(--dn-fs-base)/1.65 'Inter', 'Segoe UI', system-ui, sans-serif;
        color:var(--text);
        min-height:0;
      }
      .crs-art-preview-md h1{font:600 var(--dn-fs-2xl)/1.3 'Cormorant Garamond', Georgia, serif; color:var(--text); margin:18px 0 12px; border-bottom:2px solid var(--gold,#aa8748); padding-bottom:6px}
      .crs-art-preview-md h2{font:600 var(--dn-fs-xl)/1.3 'Cormorant Garamond', Georgia, serif; color:var(--text); margin:22px 0 10px; border-bottom:1px solid var(--border); padding-bottom:4px}
      .crs-art-preview-md h3{font:600 var(--dn-fs-lg)/1.4 'Inter', system-ui; color:var(--gold-dark,#8a6820); margin:18px 0 8px; text-transform:uppercase; letter-spacing:0.04em}
      .crs-art-preview-md h4{font:600 var(--dn-fs-base)/1.4 'Inter', system-ui; color:var(--text); margin:14px 0 6px}
      .crs-art-preview-md p{margin:6px 0 10px}
      .crs-art-preview-md ul, .crs-art-preview-md ol{margin:6px 0 12px; padding-left:24px}
      .crs-art-preview-md li{margin-bottom:4px}
      .crs-art-preview-md table{width:100%; border-collapse:collapse; margin:10px 0; font-size:var(--dn-fs-base); background:#fff; border:1px solid var(--border); border-radius:var(--dn-r-xs); overflow:hidden}
      .crs-art-preview-md table th{padding:8px 10px; background:var(--gold-ghost,#f7f5f0); color:var(--gold-dark,#8a6820); font:600 var(--dn-fs-sm) 'Inter',system-ui; text-transform:uppercase; letter-spacing:0.04em; text-align:left; border-bottom:1px solid var(--border)}
      .crs-art-preview-md table td{padding:7px 10px; border-bottom:1px solid var(--border-subtle); vertical-align:top}
      .crs-art-preview-md table tr:last-child td{border-bottom:none}
      .crs-art-preview-md strong{color:var(--text); font-weight:600}
      .crs-art-preview-md em{color:var(--text-2); font-style:italic}
      .crs-art-preview-md code{font:500 var(--dn-fs-sm) 'JetBrains Mono', Consolas, monospace; background:var(--gold-ghost); padding:1px 5px; border-radius:var(--dn-r-xs); color:var(--gold-dark)}

      .crs-art-tabs-bar{
        display:flex; justify-content:space-between; align-items:center; gap:14px;
        padding:8px 0; margin-bottom:14px; border-bottom:1px solid var(--border-subtle);
        flex-wrap:wrap;
      }
      .crs-art-tabs{display:flex; gap:4px}
      .crs-art-tab{
        background:transparent; border:none; padding:9px 16px;
        font:600 var(--dn-fs-sm) Inter,system-ui; color:var(--text-3); cursor:pointer;
        border-bottom:2px solid transparent; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
        display:inline-flex; align-items:center; gap:8px;
      }
      .crs-art-tab:hover{color:var(--text)}
      .crs-art-tab.active{color:var(--text); border-bottom-color:var(--gold)}
      .crs-art-count{
        font:700 var(--dn-fs-xs) JetBrains Mono,monospace; color:var(--gold-dark);
        background:var(--gold-ghost); padding:2px 8px; border-radius:var(--dn-r-xl);
      }
      .crs-art-tab.active .crs-art-count{background:var(--gold); color:#fff}
      .crs-art-export{display:flex; gap:6px}

      .crs-art-empty{
        padding:48px 32px; text-align:center; background:var(--card);
        border:2px dashed var(--border); border-radius:var(--dn-r-md);
      }
      .crs-art-empty-ic{font-size:var(--dn-fs-display); margin-bottom:14px}
      .crs-art-empty-title{font:600 var(--dn-fs-lg) Cormorant Garamond,Georgia,serif; color:var(--text); margin-bottom:8px}
      .crs-art-empty-desc{font:400 var(--dn-fs-base)/1.6 Inter,system-ui; color:var(--text-3); max-width:560px; margin:0 auto 18px}
      .crs-art-empty-acts{display:flex; gap:8px; justify-content:center; flex-wrap:wrap}

      .crs-art-list{display:flex; flex-direction:column; gap:10px}
      .crs-art-row{
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-md);
        padding:14px 18px; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
      }
      .crs-art-row:hover{border-color:var(--gold); box-shadow:0 4px 16px rgba(0,0,0,0.05)}
      .crs-art-head{display:flex; gap:14px; align-items:flex-start; margin-bottom:10px}
      .crs-art-ver{
        flex-shrink:0; width:50px; height:50px; border-radius:var(--dn-r-sm);
        background:var(--gold-ghost); color:var(--gold-dark);
        font:700 var(--dn-fs-lg) JetBrains Mono,monospace;
        display:flex; align-items:center; justify-content:center;
      }
      .crs-art-main{flex:1; min-width:0}
      .crs-art-title{font:500 var(--dn-fs-md) Inter,system-ui; color:var(--text); margin-bottom:4px}
      .crs-art-meta{
        display:flex; flex-wrap:wrap; gap:6px; align-items:center;
        font:400 var(--dn-fs-sm) Inter,system-ui; color:var(--text-3);
      }
      .crs-art-sekcje{display:flex; flex-wrap:wrap; gap:4px; margin-top:8px}
      .crs-art-sek{
        font:600 var(--dn-fs-xs) JetBrains Mono,monospace; color:var(--gold-dark);
        background:rgba(150,118,42,0.08); padding:2px 7px; border-radius:var(--dn-r-xl);
      }
      .crs-art-sek-more{font:500 var(--dn-fs-xs) Inter,system-ui; color:var(--text-4); padding:2px 7px}
      .crs-art-acts{display:flex; gap:5px; flex-wrap:wrap}

      .crs-art-md{
        font:400 var(--dn-fs-sm)/1.6 JetBrains Mono,Consolas,monospace;
        background:var(--surface); padding:18px; border-radius:var(--dn-r-sm);
        white-space:pre-wrap; word-break:break-word; color:var(--text);
      }

      /* Print CSS */
      @media print {
        body.printing-section .sidebar, body.printing-section header,
        body.printing-section .crs-art-tabs-bar, body.printing-section .case-view-hdr,
        body.printing-section .cv-tabs-wrap, body.printing-section .section-toolbar { display:none !important }
        body.printing-section .section{display:none !important; padding:0 !important}
        body.printing-section .section.print-target{display:block !important}
        body.printing-section .main{padding:0 !important}
        body.printing-section .content{padding:0 !important}
      }
    `;
    document.head.appendChild(s);
  })();

  console.debug('[DANACO protokol] gotowy · 15 presetów silnika danaco-core-crs (10 agentów + 5 modułów) + FAZY 1-4 CRS integration + ARTEFAKTY 2-tab + eksport DOCX/PDF/Drukuj');
})();

/* ══════════════════════════════════════════════════════════════════════
   N8 · TYP E — REANALIZA ZAKRESOWA (Dok.2 §6.3 / MASTER §3.6, C-3).
   ─────────────────────────────────────────────────────────────────────
   Dobudowa do panelu Danaco Chat (#danaco-chat-dock z hub-pulpit.redesign.js).
   Operator zgłasza zastrzeżenie (Typ E) → silnik reanalizuje wąski zakres
   (np. strategia: contra+trigger+sedzia) BEZ restartu pipeline. Ten moduł
   wizualizuje stan reanalizy:
     • OSOBNY licznik ZAWRÓĆ (C-3) — niezależny od licznika pipeline, aby
       trzecia korekta operatora nie wyzwoliła fałszywej eskalacji „3× ZAWRÓĆ".
     • Oznaczenie sekcji CHRONIONYCH (GUARD ✋) — terminy / ewidencja / akta /
       meta nie są nadpisywane (GUARD_SEKCJI → ok:false); sekcje pisalne
       (briefing / ryzyko) są zapisywalne.
   ŹRÓDŁO (ETAP 3 — scalenie SSE): zdarzenie `reanaliza` z JEDYNEGO połączenia
   SSE strony (panel czatu, hub-pulpit.redesign.js), re-emitowane na wewnętrznym
   busie jako window CustomEvent 'danaco-sse:reanaliza'. Ten moduł nie otwiera
   własnego EventSource.
   Pasek pokazuje się dopiero, gdy nadejdzie pierwsze zdarzenie reanalizy lub
   operator wyśle Typ E. Brak endpointu SSE = pasek pozostaje ukryty (łagodna
   degradacja). ADDYTYWNE: nie modyfikuje typów A–D ani logiki wysyłki czatu.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

  // Kanon C-3 (MASTER §6.4): domyślny zakres + sekcje chronione/pisalne.
  const SEKCJE_CHRONIONE = ['terminy', 'ewidencja', 'akta', 'meta'];
  const SEKCJE_PISALNE   = ['briefing', 'ryzyko'];
  const ZAWROC_LIMIT     = 3;   // próg eskalacji 3× ZAWRÓĆ (osobny licznik reanalizy)

  let _stan = {
    aktywna: false,          // czy trwa/ była reanaliza w tej sprawie
    scope: 'strategia',
    komponenty: [],
    zawroc: 0,               // OSOBNY licznik ZAWRÓĆ (C-3)
    chronione: SEKCJE_CHRONIONE.slice(),
    pisalne: SEKCJE_PISALNE.slice(),
    status: ''               // tekstowy status reanalizy
  };

  function injectCss(){
    if(document.getElementById('danaco-reanaliza-css')) return;
    const s = document.createElement('style'); s.id = 'danaco-reanaliza-css';
    s.textContent = `
      #dc-reanaliza{display:none;padding:9px 16px;border-bottom:1px solid var(--border-subtle);
        background:var(--gold-ghost,rgba(150,118,42,.06));font:500 var(--dn-fs-sm) var(--ff,Inter,system-ui);color:var(--text-2)}
      #dc-reanaliza.on{display:block}
      #dc-reanaliza .rz-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      #dc-reanaliza .rz-tag{display:inline-flex;align-items:center;gap:5px;font:700 var(--dn-fs-xs) var(--ff,Inter,system-ui);
        text-transform:uppercase;letter-spacing:.05em;color:var(--gold-dark);background:var(--card);
        border:1px solid var(--border);padding:2px 7px;border-radius:var(--dn-r-xl)}
      #dc-reanaliza .rz-scope{font:600 var(--dn-fs-sm) var(--ff,Inter,system-ui);color:var(--text)}
      #dc-reanaliza .rz-zawroc{margin-left:auto;display:inline-flex;align-items:center;gap:6px;
        font:600 var(--dn-fs-xs) var(--ff,Inter,system-ui);color:var(--text-3);font-variant-numeric:tabular-nums}
      #dc-reanaliza .rz-zawroc b{color:var(--gold-dark)}
      #dc-reanaliza .rz-zawroc.crit b{color:var(--red,#C03030)}
      #dc-reanaliza .rz-pips{display:inline-flex;gap:2px}
      #dc-reanaliza .rz-pips i{width:6px;height:6px;border-radius:50%;background:var(--border)}
      #dc-reanaliza .rz-pips i.on{background:var(--gold-dark)}
      #dc-reanaliza .rz-pips i.crit{background:var(--red,#C03030)}
      #dc-reanaliza .rz-guard{margin-top:6px;display:flex;align-items:flex-start;gap:6px;flex-wrap:wrap;
        font:400 var(--dn-fs-xs) var(--ff,Inter,system-ui);color:var(--text-4)}
      #dc-reanaliza .rz-guard .rz-glbl{font-weight:700;color:var(--text-3);white-space:nowrap}
      #dc-reanaliza .rz-sek{display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:var(--dn-r-xs);
        font:600 var(--dn-fs-xs) var(--ff,Inter,system-ui)}
      #dc-reanaliza .rz-sek.guard{color:var(--red,#C03030);background:var(--red-ghost,rgba(192,48,48,.08))}
      #dc-reanaliza .rz-sek.write{color:var(--green,#2D6B4E);background:var(--green-ghost,rgba(45,107,78,.08))}
      #dc-reanaliza .rz-status{margin-top:5px;font:400 var(--dn-fs-xs) var(--ff,Inter,system-ui);color:var(--text-3)}
    `;
    document.head.appendChild(s);
  }

  // Wstaw kontener paska reanalizy do docka (raz), tuż pod #dc-state.
  function ensureStrip(){
    const dock = document.getElementById('danaco-chat-dock');
    if(!dock) return null;
    let strip = document.getElementById('dc-reanaliza');
    if(strip) return strip;
    injectCss();
    strip = document.createElement('div');
    strip.id = 'dc-reanaliza';
    const anchor = document.getElementById('dc-state');
    if(anchor && anchor.parentNode){ anchor.parentNode.insertBefore(strip, anchor.nextSibling); }
    else { dock.appendChild(strip); }
    // Additywny nasłuch na wybór Typu E w panelu czatu — pokaż pasek od razu
    // (echo lokalne; właściwy stan dośle SSE `reanaliza`). Bez ruszania logiki wysyłki.
    if(!dock.__reanalizaTypEBound){
      const btnE = dock.querySelector('.dc-typ-btn[data-typ="E"]');
      if(btnE){ btnE.addEventListener('click', () => { try { window.__danacoReanalizaTypE && window.__danacoReanalizaTypE(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:4899'); } }); dock.__reanalizaTypEBound = true; }
    }
    return strip;
  }

  function render(){
    const strip = ensureStrip();
    if(!strip) return;
    if(!_stan.aktywna){ strip.classList.remove('on'); strip.innerHTML = ''; return; }
    const z = Math.max(0, _stan.zawroc | 0);
    const crit = z >= ZAWROC_LIMIT;
    let pips = '';
    for(let i = 0; i < ZAWROC_LIMIT; i++) pips += '<i class="' + (i < z ? ('on' + (crit ? ' crit' : '')) : '') + '"></i>';
    const guardSek = (_stan.chronione || []).map(s => '<span class="rz-sek guard" title="Sekcja chroniona — GUARD_SEKCJI blokuje zapis (C-3)">✋ ' + esc(s) + '</span>').join('');
    const writeSek = (_stan.pisalne || []).map(s => '<span class="rz-sek write" title="Sekcja pisalna — reanaliza może nadpisać">✎ ' + esc(s) + '</span>').join('');
    const kompTxt = (_stan.komponenty && _stan.komponenty.length) ? ' · ' + esc(_stan.komponenty.join(' + ')) : '';
    strip.innerHTML =
      '<div class="rz-row">' +
        '<span class="rz-tag">E · reanaliza</span>' +
        '<span class="rz-scope">' + esc(_stan.scope || 'strategia') + kompTxt + '</span>' +
        '<span class="rz-zawroc' + (crit ? ' crit' : '') + '" title="Osobny licznik ZAWRÓĆ reanalizy (C-3) — niezależny od pipeline">' +
          'ZAWRÓĆ <span class="rz-pips">' + pips + '</span> <b>' + z + '/' + ZAWROC_LIMIT + '</b>' +
        '</span>' +
      '</div>' +
      '<div class="rz-guard"><span class="rz-glbl">GUARD ✋</span>' + guardSek + writeSek + '</div>' +
      (_stan.status ? '<div class="rz-status">' + esc(_stan.status) + '</div>' : '') +
      (crit ? '<div class="rz-status" style="color:var(--red,#C03030);font-weight:600">⚠ 3× ZAWRÓĆ — reanaliza wymaga decyzji operatora (checkpoint).</div>' : '');
    strip.classList.add('on');
  }

  // Zaktualizuj stan z payloadu zdarzenia `reanaliza`.
  function applyReanaliza(d){
    if(!d || typeof d !== 'object'){ return; }
    _stan.aktywna = true;
    if(d.scope) _stan.scope = d.scope;
    if(Array.isArray(d.komponenty)) _stan.komponenty = d.komponenty;
    if(Array.isArray(d.sekcje_chronione)) _stan.chronione = d.sekcje_chronione;
    if(Array.isArray(d.sekcje_pisalne)) _stan.pisalne = d.sekcje_pisalne;
    // Osobny licznik ZAWRÓĆ — przyjmij wartość z serwera, albo inkrementuj na sygnał.
    if(d.zawroc != null && !isNaN(d.zawroc)) _stan.zawroc = Number(d.zawroc);
    else if(d.licznik_zawroc != null && !isNaN(d.licznik_zawroc)) _stan.zawroc = Number(d.licznik_zawroc);
    else if(d.decyzja === 'ZAWROC' || d.decyzja === 'ZAWRÓĆ' || d.zawroc_inkrement) _stan.zawroc = (_stan.zawroc | 0) + 1;
    if(d.status || d.komunikat) _stan.status = d.status || d.komunikat;
    render();
  }
  // Globalny punkt wejścia — pozwala panelowi czatu (lub innym) wstrzyknąć stan
  // reanalizy bez dodatkowego łącza SSE.
  window.__danacoReanalizaUpdate = applyReanaliza;

  // Echo lokalne wysyłki Typu E — pokaż pasek od razu (zanim dojdzie SSE).
  window.__danacoReanalizaTypE = function(scope){
    _stan.aktywna = true;
    if(scope) _stan.scope = scope;
    if(!_stan.status) _stan.status = 'Zastrzeżenie przyjęte — reanaliza zakresowa w toku (bez restartu pipeline).';
    render();
  };

  // ETAP 3 (scalenie SSE): moduł NIE otwiera już własnego EventSource.
  // Panel czatu (hub-pulpit.redesign.js) utrzymuje jedno połączenie SSE na
  // stronę i re-emituje zdarzenia nazwane jako window CustomEvent
  // 'danaco-sse:<nazwa>' — tu nasłuchujemy wyłącznie 'danaco-sse:reanaliza'.
  // Łagodna degradacja zachowana: brak zdarzeń (SSE niepodłączone / brak
  // endpointu) = pasek pozostaje ukryty. Nasłuch instalowany raz na stronę;
  // flaga _busAktywny odtwarza dotychczasowe podłączanie/odłączanie per zakładka.
  let _busPodpiety = false;
  let _busAktywny = false;
  function polaczSSE(){
    _busAktywny = true;
    if(_busPodpiety) return;
    _busPodpiety = true;
    window.addEventListener('danaco-sse:reanaliza', ev => {
      if(!_busAktywny) return;
      applyReanaliza(ev && ev.detail);   // detail = dane już sparsowane na busie (zamiast e.data)
    });
  }
  function rozlaczSSE(){ _busAktywny = false; }

  // Reset stanu reanalizy przy zmianie sprawy.
  function resetDlaSprawy(){
    _stan = { aktywna:false, scope:'strategia', komponenty:[], zawroc:0,
              chronione:SEKCJE_CHRONIONE.slice(), pisalne:SEKCJE_PISALNE.slice(), status:'' };
    const strip = document.getElementById('dc-reanaliza');
    if(strip){ strip.classList.remove('on'); strip.innerHTML = ''; }
  }

  // Boot: gdy dock czatu istnieje i jesteśmy na pulpicie sprawy — podłącz strip + SSE.
  function boot(){
    function hook(){
      if(typeof window.goTab !== 'function'){ setTimeout(hook, 300); return; }
      if(window.goTab.__reanalizaHooked) return;
      const _g = window.goTab;
      window.goTab = function(t){
        const r = _g.apply(this, arguments);
        try {
          if(t === 'pulpit-sprawy'){
            // dock tworzony przez panel czatu (__danacoChatBoot) — zaczekaj aż istnieje.
            (function waitDock(n){
              if(document.getElementById('danaco-chat-dock')){ ensureStrip(); render(); polaczSSE(); }
              else if(n < 20) setTimeout(() => waitDock(n + 1), 250);
            })(0);
          } else {
            rozlaczSSE();
          }
        } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:5002'); }
        return r;
      };
      window.goTab.__reanalizaHooked = true;
    }
    hook();
    // Reset paska przy przełączeniu aktywnej sprawy.
    (function hookCase(){
      if(typeof window.setActiveCase === 'function' && !window.setActiveCase.__reanalizaHooked){
        const _s = window.setActiveCase;
        window.setActiveCase = function(){ const r = _s.apply(this, arguments); try { resetDlaSprawy(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-protokol.js:5012'); } return r; };
        window.setActiveCase.__reanalizaHooked = true;
      } else if(typeof window.setActiveCase !== 'function'){ setTimeout(hookCase, 400); }
    })();
    console.debug('[DANACO reanaliza · Typ E (N8/C-3)] gotowy — osobny licznik ZAWRÓĆ + GUARD sekcji chronionych');
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
