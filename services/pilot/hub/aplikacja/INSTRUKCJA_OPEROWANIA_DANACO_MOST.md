<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Danaco HUB ↔ Claude (plugin danaco-core-crs) — instrukcja operowania

**Wersja:** 2026-06-10 · pełne pokrycie funkcji HUB względem pluginu `danaco-core-crs`.

---

## 1. Jak to działa (obieg w tle, zero kopiuj/wklej)

```
[Ty klikasz przycisk w HUB]
        ↓  POST /api/inbox
_mcp_inbox/job_….json  (status NOWE)
        ↓  CLAUDE COWORK wykonuje zlecenie (zadanie cykliczne albo na żądanie)
Claude (skill danaco-most) wykonuje narzędzia silnika wg presetu
        ↓
hub_sync_vault → vault.json  (wyniki widoczne w UI HUB)
hub_outbox_zapisz → _mcp_outbox/  (raport zlecenia)
status zlecenia → GOTOWE | BLAD | CZEKA_NA_OPERATORA
```

**Wykonawca zleceń: Claude Cowork (nie Claude Code).**
- **Automatycznie:** zaplanowane zadanie Cowork `danaco-most-skrzynka` opróżnia skrzynkę **co 5 minut** (działa, gdy aplikacja Claude jest otwarta; zarządzanie: sekcja „Scheduled" w Cowork). Model wykonawczy = model aplikacji Claude.
- **Na żądanie:** w czacie Cowork napisz „**obsłuż skrzynkę HUB**" — natychmiastowy cykl.
- **Uruchomienie aplikacji:** skrót „**Danaco HUB**" na pulpicie — serwer (port 18765) + aplikacja w przeglądarce (`URUCHOM_DANACO_HUB.bat`).
- Wariant Claude Code (`URUCHOM_MOST_WATCHER.bat`, headless `claude -p`) — **wycofany z autostartu**; pozostaje wyłącznie jako opcja awaryjna i wymaga zalogowanego Claude Code.

**Odbiór wyników w aplikacji:**
- pasek statusu kolejki + „↻ Odśwież wyniki" w modalu silnika (pill statusu na topbarze);
- sekcja sprawy **Analiza prawna → „📚 Opracowania Claude"** — artefakty (md/DOCX/PDF) z podglądem;
- baner sprawy / Mapa / Karta / Terminarz — zasilane automatycznie przez sync-back do `vault.json`;
- UI sam odpytuje kolejkę co 15 s po wysłaniu zlecenia i odświeża vault po jej opróżnieniu.

---

## 2. Przyciski → presety pluginu (kanon)

**Reguła orkiestratora (wiążąca, wszystkie zlecenia):** każdą interakcję z Claude otwiera **DanacoOrchestrator** — przed sekwencją presetu wykonawca wywołuje `orchestrator_deleguj` (rozpoznanie właściwości + delegacja do odpowiedniego komponentu analitycznego), a po sekwencji odbiera ocenę jakości wyniku, odnotowaną w logu zlecenia. Presety analityczne realizują orkiestrację natywnie: `analiza`/`aktualizacja` przez `orchestrator_petla`, `etap` przez `orchestrator_etap`. Żaden komponent nie pracuje poza delegacją orkiestratora. (Egzekwowane promptem watchera — `most_watcher.PROMPT` — oraz nagłówkiem promptu eksportowego HUB.)

### Presety główne (modal silnika, sekcja „DanacoMost — zlecenia dla Claude")

| Przycisk | Preset | Sekwencja narzędzi silnika |
|---|---|---|
| 🏷️ Metadane z akt | `metadane` | tools_pdf_tekst/OCR → hub_metadane_zapisz (baner sprawy) |
| ✅ Audyt | `audyt` | gate_audyt (bramki 0–9) |
| ⏰ Terminy | `terminy` | terminy_skanuj (alerty 30/14/7/3/1 dni) |
| 📝 Pismo (brief → akceptacja) | `pismo` (punkt kontrolny) | terminy_skanuj → studio_draft → **STOP po briefie** → gate_audyt |
| ✔️ Akceptuję brief → pismo | `akcept_brief` | studio_draft (kontynuacja) → gate_audyt |
| 🔍 Analiza | `analiza` | orchestrator_petla → terminy_skanuj → studio_analiza_prawna |
| 🔄 Aktualizacja (delta) | `aktualizacja` | sprawa_projekcja → sprawa_diff → terminy_skanuj → orchestrator_petla |
| 🎤 Wokanda | `wokanda` | studio_memorandum_rozprawa |

### Etapy pipeline (preset `etap` + parametry.klaster — kanon KLASTRY_OPERACYJNE)

🚪 Wejście i ramowanie (DanacoIntake) · 🧩 Diagnostyka akt (DanacoDiagnostic) · ⚖️ Prawo i orzecznictwo (DanacoLex) · 🧠 Subsumpcja (DanacoRatio) · 🛡️ Kontrargumentacja (DanacoContra) · 🎯 Strategia i prognoza (DanacoStrategia) · ✍️ Redakcja pisma (DanacoStudio) · ✅ Audyt jakości (DanacoGate) · ⚙️ Wykonanie i egzekucja (DanacoEgzekucja) · 🧭 Sterowanie (DanacoControl)

Etapy uruchamiasz w kolejności sprawy; każdy działa jako jednostka (`orchestrator_etap` = delegacja agentowa + ocena jakości po każdym komponencie).

### Presety rozszerzone HUB (nowe)

| Gdzie | Preset | Działanie |
|---|---|---|
| Akta sprawy → ikony przy dokumencie: **📄 / 📋 / 🤖** | `dokument` | 📄 OCR (zapis `.ocr.txt`) · 📋 streszczenie + klasyfikacja dowodowa (RDZEŃ/TŁO/POMOCNICZE) · 🤖 pełna analiza dokumentu — zawsze na treści pliku, z cytatem-dowodem odczytu |
| Modal silnika i sekcja Analiza prawna → **✏️ Zlecenie indywidualne** | `zlecenie` | Twoje własne polecenie/uwagi; Claude wykonuje je narzędziami silnika (LEX, rejestr, akta), wynik = artefakt „Analiza prawna" |

Dodatkowo: instrukcje ze starych przycisków „agent-N" wędrują w zleceniu jako `parametry.uwagi` — wykonawca traktuje je jako wiążące uwagi operatora.

---

## 3. Tok pisma z punktem kontrolnym

1. Klik **📝 Pismo** → Claude robi terminy + brief i **zatrzymuje się** (`CZEKA_NA_OPERATORA`).
2. Czytasz brief (artefakty / pulpit sprawy).
3. Klik **✔️ Akceptuję brief → pismo** → Claude redaguje pełne pismo (wzorzec A–I) i audytuje (werdykt DOPUSZCZONE / DO POPRAWY / ZABLOKOWANE).

---

## 4. Diagnostyka

- **Zlecenie wisi w NOWE** → otwórz aplikację Claude (zadanie cykliczne działa tylko przy otwartej aplikacji) albo w Cowork napisz „obsłuż skrzynkę HUB"; najbliższy automatyczny cykl: maks. 5 min.
- **BLAD w outbox** → powód w polu `log` wyniku (modal silnika → Odśwież wyniki).
- **Serwer nie odpowiada** → `START_DANACO.bat` (sam zwalnia port 18765).
- Status `engine: False` w modalu dotyczy tylko starego silnika HTTP — obieg przez skrzynkę DanacoMost działa niezależnie od niego.

## 5. Zmienione pliki

- `serwer_hub.py` — MCP_PRESETY + `dokument`, `zlecenie`;
- `most_watcher.py` — prompt cyklu rozszerzony o presety `dokument`/`zlecenie` i honorowanie `parametry.uwagi`;
- `hub-silnik.js` — przyciski `metadane`/`akcept_brief`, pole zlecenia indywidualnego, przekazywanie uwag z przycisków agent-N;
- `hub-case-sections.js` — akcje per-dokument (OCR/streszczenie/analiza), panel „Opracowania Claude" w sekcji Analiza prawna, zlecenie indywidualne.
