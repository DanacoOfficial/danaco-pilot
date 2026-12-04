// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   INSTRUKCJA DLA SILNIKA — pełny tekst wywołania agenta
   ════════════════════════════════════════════════════════════════════
   To jest dokładnie to, co dostaje model przy każdym wywołaniu agenta
   silnika z Huba: środowisko, agent, rygor z progami, kontekst sprawy,
   misja, metodologia, wymagane wywołania, zadanie, format wyjścia,
   samokontrola, zakazy stylistyczne, instrukcje operatora i stopka.

   Wyjęte z hub-protokol.js (dawne `engineCall`). Tekst po przeniesieniu
   jest identyczny co do bajtu — sprawdzone wzorcem wszystkich presetów
   zapisanym w przeglądarce przed zmianą i porównanym po niej.

   Dwie rzeczy wchodzą parametrem zamiast z przestrzeni globalnej:
   konfiguracja CRS (`crs`, jak w konfiguracja-silnika.js) oraz chwila
   wygenerowania (`czas`). Bez tego tekstu nie dało się sprawdzić
   w Node — stopka zmieniała się co milisekundę.

   Kontekst sprawy składa zrodlo/kontekst-sprawy.js — ten sam moduł,
   który hub-protokol.js wołał dotąd przez `window.__buildProtokolContext`.

   Nazwę globalną nadaje `zgodnosc.js`; testy: `testy/instrukcja-silnika.test.js`.
   ════════════════════════════════════════════════════════════════════ */
import { PROGI_LEX, PROGI_STYL, rygor, rezim, trybPracy, instrukcjeAgenta } from './konfiguracja-silnika.js';
import { zbuduj as kontekstSprawy } from './kontekst-sprawy.js';

/* Metodologia agentów (dawne AGENT_META) — przez ten sam obiekt globalny,
   bez nowej nazwy na granicy: hub-protokol.js sięga po nią wyłącznie po to,
   żeby podać ją tutaj. */
export { METODOLOGIA_AGENTOW, metaAgenta } from './metodologia-agentow.js';
/* Presety okna eksportu (dawne PRESETY) — tą samą drogą i z tego samego
   powodu: hub-protokol.js składa z nich `prompt`, niczego więcej nie dodaje. */
export { PRESETY_SILNIKA } from './presety-silnika.js';

/**
 * @typedef {{lac?: string, misja?: string, metodologia?: string[], wywolania?: string[],
 *            progi_specyficzne?: string[], samokontrola?: string[]}} MetaAgenta
 * @typedef {{
 *   agent: string,
 *   sprawa: Record<string, any>,
 *   magazyn?: Record<string, any> | null,
 *   dodatek?: string,
 *   zadanie: string,
 *   klucz?: string | null,
 *   meta?: MetaAgenta | null,
 *   sekcje?: string[],
 *   szablon?: string | null,
 *   crs?: import('./konfiguracja-silnika.js').KonfiguracjaCrs,
 *   czas: string,
 * }} Wywolanie
 */

/* Opis trybu pracy dopisywany w nagłówku; tryb spoza listy — bez opisu. */
const OPIS_TRYBU = {
  'STANDARD':  '(pełny tok /danaco-dissect — wszystkie etapy + audyt 0–9)',
  'EMERGENCY': '(fast-path dla terminów <48h — etapy krytyczne, audyt skrócony)',
  'PREVIEW':   '(wersja robocza bez audytu — do iteracji)',
  'PRODUKCJA': '(wszystkie bramki wymagane DOPUSZCZONE)',
  'AUDYT':     '(tylko /danaco-gate na istniejącym piśmie)',
};

/** @param {unknown} x */
const niepustaLista = x => Array.isArray(x) && x.length > 0;

/**
 * Pełny tekst instrukcji dla silnika.
 * @param {Wywolanie} w
 */
export function zloz(w){
  const vc = w.magazyn || null;
  const c = w.sprawa;
  const klucz = w.klucz || null;
  const meta = w.meta || null;
  const crs = w.crs || {};
  const r = rygor(vc, crs);
  const p = PROGI_LEX[r];
  const s = PROGI_STYL[r];
  const sekcje = w.sekcje || [];
  const szablon = w.szablon || null;

  let out = '';
  // ── 1. NAGŁÓWEK ───────────────────────────────────────────
  out += '# AKTYWUJ system Danaco Core CRS\n';
  out += '## ŚRODOWISKO\n';
  out += '- Plugin: **danaco-core-crs** (orkiestrator + rejestr stanu sprawy `.danaco-index`/`.danaco-log` + 10 etapów analizy / 32 komponenty eksperckie; audyt w bramkach 0–9)\n';
  out += '- REGUŁA ORKIESTRATORA (wiążąca): każdą pracę otwiera **DanacoOrchestrator** — rozpoznaje zadanie i deleguje je wg właściwości do odpowiedniego komponentu (orchestrator_deleguj / orchestrator_petla / orchestrator_etap); po wykonaniu odbiera ocenę jakości wyniku. Żaden komponent nie pracuje poza delegacją orkiestratora.\n';
  out += '- Baza Danaco LEX: ustawy, tezy orzecznictwa SN/SA, linie orzecznicze, komentarze doktrynalne — podstawy wyłącznie z bazy, rejestr prowenancji cytatów\n';
  out += '- Mapa forum: 11 SA + 46 SO + 16 WSA + NSA + SN\n';
  const tryb = trybPracy(vc, crs);
  const opisTrybu = Object.prototype.hasOwnProperty.call(OPIS_TRYBU, tryb) ? OPIS_TRYBU[tryb] : '';
  out += '- Tryb pracy: **' + tryb + '** ' + opisTrybu + '\n\n';

  // ── 2. AGENT / MODUŁ ──────────────────────────────────────
  out += '## AGENT / MODUŁ\n';
  out += '**' + w.agent + '**' + (meta && meta.lac && meta.lac !== '—' ? ' *(' + meta.lac + ')*' : '') + '\n';
  if(szablon) out += 'Szablon DOCX artefaktu: `' + szablon + '`\n';
  out += '\n';

  // ── 3. REŻIM PRACY ────────────────────────────────────────
  out += '## REŻIM PRACY\n';
  out += 'Rygor pisma: **' + r + '**' + (r === 'sciezka_sn' ? ' — najwyższy (kasacja SN, skarga TK, sprawy precedensowe)' : r === 'rygor' ? ' — standard procesowy (pisma do SO/SA, apelacje)' : ' — liberalny (wersja robocza, brief operatora)') + '\n\n';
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

  // ── 4. KONTEKST SPRAWY ────────────────────────────────────
  out += kontekstSprawy(c, vc) + '\n';

  // ── 5. MISJA AGENTA ───────────────────────────────────────
  if(meta && meta.misja){
    out += '\n## MISJA AGENTA\n' + meta.misja + '\n';
  }

  // ── 6. METODOLOGIA MYŚLENIA ───────────────────────────────
  if(meta && niepustaLista(meta.metodologia)){
    out += '\n## METODOLOGIA MYŚLENIA (kolejność operacji)\n';
    meta.metodologia.forEach(k => { out += '- ' + k + '\n'; });
  }

  // ── 7. WYWOŁANIA MODUŁÓW SILNIKA ──────────────────────────
  if(meta && niepustaLista(meta.wywolania)){
    out += '\n## WYMAGANE WYWOŁANIA MODUŁÓW SILNIKA\n';
    meta.wywolania.forEach(x => { out += '- `' + x + '`\n'; });
  }

  // ── 8. PROGI SPECYFICZNE TEGO AGENTA ──────────────────────
  if(meta && niepustaLista(meta.progi_specyficzne)){
    out += '\n## PROGI LICZBOWE TEGO AGENTA (twarde, walidowane)\n';
    meta.progi_specyficzne.forEach(pr => { out += '- ' + pr + '\n'; });
  }

  // ── 9. ZADANIE ────────────────────────────────────────────
  out += '\n## ZADANIE\n' + w.zadanie + '\n';

  // ── 10. WYMAGANY FORMAT WYJŚCIA (markdown) ────────────────
  if(sekcje.length){
    out += '\n## WYMAGANY FORMAT WYJŚCIA (markdown)\n';
    out += 'Zwróć JEDEN dokument markdown ze WSZYSTKIMI poniższymi sekcjami w dokładnie tej kolejności. Każda sekcja zaczyna się od nagłówka `## NAZWA_SEKCJI` (bez emoji, bez ozdobników). Treść sekcji wewnątrz — listą punktowaną lub akapitami. Aplikacja HUB parsuje sekcje po nagłówkach — nie zmieniaj nazw.\n\n';
    out += '**Wymagane sekcje:**\n';
    sekcje.forEach(sec => { out += '- `## ' + sec + '`\n'; });
    out += '\n**Konwencja zapisu wewnątrz sekcji:**\n';
    out += '- listy punktowane: `- ` na początku linii\n';
    out += '- daty: `YYYY-MM-DD`\n';
    out += '- dowody: `D-XX | k.NN` (pinpoint dokumentu)\n';
    out += '- przepisy: `art. N § M Akt` (np. `art. 286 § 1 KK`)\n';
    out += '- orzeczenia: `SYGNATURA · sąd · data · teza`\n';
    out += '- siła zarzutu: `[siła: 1-5]` na końcu pozycji\n';
    out += '- ryzyko: `[poziom: niskie|średnie|wysokie|krytyczne]`\n';
  }

  // ── 11. SAMOKONTROLA PRZED ZWROTEM ────────────────────────
  if(meta && niepustaLista(meta.samokontrola)){
    out += '\n## SAMOKONTROLA PRZED ZWROTEM ODPOWIEDZI\n';
    out += 'Zanim zwrócisz odpowiedź — odpowiedz sobie na poniższe pytania. Jeśli choć jedno odpowiedź "nie" — **wróć i popraw**.\n';
    meta.samokontrola.forEach(pytanie => { out += '- [ ] ' + pytanie + '\n'; });
  }

  // ── 12. ZAKAZY (DanacoStyl) ───────────────────────────────
  out += '\n## ZAKAZY STYLISTYCZNE (DanacoStyl, Gate 6)\n';
  out += '- ZAKAZ zwrotów hedgingu: `wydaje się`, `być może`, `prawdopodobnie`, `można uznać`, `nie wykluczone` (max ' + s.hedging_max + ' wystąpień w całej odpowiedzi)\n';
  out += '- ZAKAZ placeholderów typu `[do uzupełnienia]`, `HIPOTEZA_ORZECZNICZA`, `XXX` w finalnej odpowiedzi (poza wyraźnie oznaczonymi brakami akt)\n';
  out += '- ZAKAZ cytowania orzeczeń BEZ wcześniejszego wywołania `wzmocnij()` / `znajdz_linie_orzecznicze()` — sygnatura musi istnieć w bazie LEX\n';
  out += '- ZAKAZ tez bez pinpointu D-XX (FAKT_NIEUDOWODNIONY = blokada KRYTYCZNA w Gate 2)\n';

  // ── 12b. INSTRUKCJE DOMYŚLNE OPERATORA (settings.crs.agenci[X].instrukcje)
  const domyslne = klucz ? instrukcjeAgenta(klucz, crs) : '';
  if(domyslne){
    out += '\n## INSTRUKCJE DOMYŚLNE OPERATORA (z konfiguracji silnika)\n' + domyslne + '\n';
  }

  // ── 13. DODATKOWE INSTRUKCJE OPERATORA (ad hoc z okna eksportu)
  if(w.dodatek){
    out += '\n## DODATKOWE INSTRUKCJE OPERATORA (ad-hoc dla tego wywołania)\n' + w.dodatek + '\n';
  }

  // ── 14. STOPKA ────────────────────────────────────────────
  out += '\n---\n';
  out += '_Wygenerowano przez Danaco HUB · ' + w.czas + '_\n';
  out += '_Sprawa: ' + (c.sygnatura || c.folder) + ' · Rygor: ' + r + ' · Reżim: ' + rezim(vc, crs) + ' · Tryb: ' + tryb + ' · Preset: ' + (klucz || '—') + '_\n';

  return out;
}
