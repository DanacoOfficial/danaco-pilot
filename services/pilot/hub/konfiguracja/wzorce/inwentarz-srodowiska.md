---
name: Inwentarz środowiska Danaco LexAI Pro
description: Grounding dla Operatora — realny wykaz Skills, subagentów i 69 narzędzi MCP silnika danaco-lexai-pro; punkt odniesienia przy redakcji instrukcji, aby nie odwoływać się do bytów nieistniejących.
product: Danaco Core CRS
version: 1.0
date: 2026-07-15
mark: dokument wewnętrzny · warstwa konfiguracji · grounding
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# INWENTARZ ŚRODOWISKA — DANACO LEXAI PRO

Dokument pomocniczy (rusztowanie). Zawiera **wyłącznie byty realnie istniejące** w środowisku silnika `danaco-lexai-pro` w chwili sporządzenia. Służy Operatorowi jako punkt odniesienia przy pisaniu docelowego pakietu instrukcji (systemowa · kontraktowa · prawna), tak aby żadna instrukcja nie powoływała nieistniejących Skills, subagentów ani narzędzi.

> **Zasada:** nazwy Skills, subagentów i narzędzi w instrukcjach muszą mieć pokrycie w niniejszym inwentarzu. Byty, których tu nie ma — nie istnieją w tym środowisku.
>
> **Uwaga (przyczyna korekty A6):** w środowisku **NIE istnieją** Skills `skill-creator`, `engineering:debug`, `engineering:architecture`, `operations:process-doc`, `engineering:documentation`. Katalog Skills to wyłącznie rodzina `danaco-lexai-pro` (sekcja A). Poprzedni silnik `danaco-core` i jego narzędzia (`studio_artefakt`, `run_intake`/`run_initiator`, `run_audit`, `case_get`, `status_update`, `hub_outbox_zapisz`, `hub_akta_lista`, `tools_pdf_tekst`/`tools_ocr_pdf`) **nie istnieją** — zastąpił je zestaw z sekcji C.

Źródła prawdy:
- Skills: `~/.claude/skills/danaco-lexai-pro/skills/`
- Subagenci: `~/.claude/skills/danaco-lexai-pro/agents/`
- Narzędzia MCP: `/danaco-server/danaco-projects/danaco-core/repositories/mosty-mcp/mosty/serwer-lexai-pro/serwer/narzedzia/` (usługa danaco-mcp, 127.0.0.1:8766, https://mcp.danaco-core.pl/mcp) (dekorator `@narzedzie`), prefiks wywołań `mcp__danaco-lexai-pro__*`

---

## A. SKILLS — realny katalog (11)

| Skill | Obszar / opis |
|---|---|
| `etap-pierwszy` | Etap pierwszy — czynności wstępne i kancelaryjne (bloki 1–6): przyjęcie zgłoszenia, obsługa wpływu przez Sekretarza, raport zbiorczy, uzgodnienie toru z Operatorem, plan i zarządzenia. Wykonawca: Senior Partner. |
| `linia-i-postepowanie-glowne` | Linia I etapu drugiego — Postępowanie Główne: pełna analiza sprawy od podstaw (I.1–I.7), od inwentaryzacji akt po strategię i argument rozstrzygający; zamknięta weryfikacją i kontrą Partnera. |
| `linia-ii-postepowanie-pionowe` | Linia II — Postępowanie Pionowe: środek zaskarżenia od orzeczenia (II.1–II.6), od sygnatury sprawy głównej po strategię zaskarżenia. |
| `linia-iii-postepowanie-poziome` | Linia III — Postępowanie Poziome: wniosek incydentalny (III.1–III.4), od rejestracji po analizę wpływu na postępowanie główne. |
| `linia-iv-postepowanie-w-sprawie-biezacej` | Linia IV — Postępowanie w Sprawie Bieżącej: obsługa zdarzenia w toku (IV.1–IV.6), od kwalifikacji skutku po rozstrzygnięcie o dalszych czynnościach. |
| `linia-v-postepowanie-incydentalne` | Linia V — Postępowanie Incydentalne: czynności równoległe obok pozostałych linii po ziszczeniu przesłanek (V.1). |
| `sad-probny` | Sąd próbny: konfrontacja zasadniczej linii z kontrą Partnera przed Sędzią Sądu Próbnego; werdykt wg czterech przesłanek. Wykonywany, jeżeli uzgodniony w torze — po etapie drugim, przed redakcją. |
| `procedura-redakcyjna` | Procedura redakcyjna: od konspektu pisma przez opracowania sprawy i redakcję po korektę kontrolną i pakiet redakcyjny; punkty STOP i rozgałęzienia. |
| `wydanie-dokumentow` | Zakończenie procedury: przedłożenie do wydania, dopuszczenie (jedyna decyzja końcowa Operatora), wydanie finalnej paczki DOCX+PDF, obieg następczy. |
| `detective-approach` | Moduł kompetencji śledczych Detektywa — pełna swoboda metody, jedno zobowiązanie rezultatu (argument rozstrzygający albo rozbiór stanowiska strony przeciwnej). Dołączany wyłącznie do agenta typu detektyw. |
| `most-hub` | Pętla mostu z aplikacją Danaco Hub: drenowanie skrzynki zleceń Operatora, wykonanie zlecenia i odbicie stanu do skrzynki wyników oraz magazynu spraw. |

### A.1. Mapowanie obszar → Skill (do tabeli obowiązkowych Skills)

| Obszar zadania | Skill |
|---|---|
| przyjęcie wpływu / zgłoszenia | `etap-pierwszy` |
| postępowanie główne | `linia-i-postepowanie-glowne` |
| środek zaskarżenia | `linia-ii-postepowanie-pionowe` |
| wniosek incydentalny | `linia-iii-postepowanie-poziome` |
| sprawa bieżąca (zdarzenie w toku) | `linia-iv-postepowanie-w-sprawie-biezacej` |
| incydent równoległy | `linia-v-postepowanie-incydentalne` |
| redakcja pisma | `procedura-redakcyjna` |
| sąd próbny | `sad-probny` |
| wydanie dokumentów | `wydanie-dokumentow` |
| dochodzenie / argument rozstrzygający | `detective-approach` |
| most z aplikacją Hub | `most-hub` |

---

## B. SUBAGENCI — realny wykaz (6)

| Subagent (typ) | Imię | Rola |
|---|---|---|
| `sekretarz` | Donna | Subagent kancelaryjno-ewidencyjny — pełna obsługa jednego wpływu (podział pliku, rozpoznanie tekstu, przydział do spraw, założenie teczek, rejestracja, Referat z propozycją dekretacji). Powoływany przez Senior Partnera w etapie pierwszym. |
| `junior-partner` | Rachel · Katrina · Amanda · Harold · Benjamin | Subagent analityczny — jedna oznaczona czynność analityczna/rozpoznawcza/opracowanie w granicach powołania, zakończona Referatem. Profile: referent akt, analityk prawny, strateg, redaktor. Wystąpienia równoległe. |
| `partner-weryfikacyjny` | Louis | Subagent weryfikacyjny — kontrola i ocena Referatów oraz pism Junior Partnerów (protokół weryfikacji); przed sądem próbnym buduje kontrę wobec zasadniczej linii. |
| `detektyw` | Sean | Subagent dochodzeniowo-wywiadowczy — poszukiwanie argumentu rozstrzygającego i rozbiór stanowiska strony przeciwnej. Kompetencje z modułu `detective-approach`; udział po strategii, po uzgodnieniu toru. |
| `sedzia-sadu-probnego` | Jessica | Subagent orzekający w sądzie próbnym — werdykt wg czterech przesłanek (konkretność, podstawa normatywna, trafność, skuteczność). Powołanie jednorazowe na posiedzenie. |
| `asystent-senior-partnera` | Mike | Subagent doradczo-analityczny — udział doradczy w czynnościach koncepcyjnych i decyzyjnych Senior Partnera, na jego wezwanie; powołanie trwałe, z zachowaniem kontekstu konsultacji. |

Wykonawca kontraktu (model główny) to **Senior Partner** — nie jest subagentem, prowadzi całość.

---

## C. NARZĘDZIA MCP — pełny wykaz (69)

Prefiks wywołania: `mcp__danaco-lexai-pro__<nazwa>`. Pogrupowane rodzinami.

### C.1. Środowisko (1)
- `srodowisko` — rozpoznanie stanu środowiska pracy: wykaz narzędzi, rodziny, repertorium, wersje składników.

### C.2. `lex_` — źródła prawa DANACO LEX (12)
- `lex_szukaj` — wyszukiwanie w kolekcji: dokładne, morfologiczne i znaczeniowe.
- `lex_artykul` — treść artykułu aktu prawnego z metryką obowiązywania.
- `lex_orzecznictwo` — wykaz orzeczeń do zagadnienia/przepisu z tezami i sygnaturami.
- `lex_komentarz` — komentarz doktrynalny do przepisu.
- `lex_pakiet` — pakiet źródeł do zagadnienia (przepisy + orzeczenia + komentarze).
- `lex_aktualnosc` — obowiązywanie przepisu we wskazanej dacie.
- `lex_wiernosc_cytatu` — zgodność przywołanej tezy z treścią orzeczenia (kontrola przywołań).
- `lex_prowenancja_orzeczenia` — pochodzenie orzeczenia, publikator, powiązane przepisy.
- `lex_manifest` — manifest kolekcji (liczba aktów, orzeczeń, komentarzy, data aktualizacji).
- `lex_stan` — stan DANACO LEX: łącze prywatne, osiągalność API, stan kolekcji.
- `lex_synchronizacja_diff` — zmiany kolekcji od wskazanej daty.
- `lex_eksport` — eksport materiału z kolekcji do teczki sprawy (podfolder `lex/`).

### C.3. `akta_` — akta i stan sprawy (7)
- `akta_zaloz` — założenie teczki: numer ewidencyjny, pięć podfolderów, komplet plików (Karta · Mapa · Rejestr).
- `akta_inwentarz` — wykaz plików teczki wg podfolderów (wielkość, data).
- `akta_mapa_stanu` — Karta Sprawy + podsumowanie Mapy + ostatnie wpisy Rejestru.
- `akta_odczytaj_ustalenie` — odczyt wskazanej sekcji Mapy Sprawy.
- `akta_zapisz_ustalenie` — zapis ustalenia do sekcji Mapy (podnosi wersję Mapy).
- `akta_tor` — zapis uzgodnienia toru postępowania do Karty Sprawy.
- `akta_zmien_oznaczenie` — zmiana sygnatury/strony ze zmianą nazwy teczki.

### C.4. Ewidencja kancelaryjna — `repertorium_` / `dziennik_` / `rejestr_` (5)
- `repertorium_wpisz` — dekretacja sygnatury: nowa sprawa albo czynność (dekretacja · przydział · czynność · korekta · kalibracja · zamknięcie).
- `dziennik_korespondencji_wpisz` — wpis do Dziennika Korespondencji (wpływ/wysyłka) z przypisaniem do sprawy.
- `rejestr_sprawy_dopisz` — dopisanie wpisu biegu sprawy (czynność, wykonawca, wynik, narzędzia, status).
- `rejestr_sprawy_przyrost` — wpisy Rejestru od wskazanego numeru (odczyt zmian).
- `rejestr_sprawy_weryfikuj` — kontrola ciągłości numeracji, statusów, chronologii.

### C.5. `dokument_` — obsługa dokumentów (11)
- `dokument_tekst_pdf` — warstwa tekstowa PDF (bez OCR), całość albo zakres stron.
- `dokument_rozpoznaj_pdf` — OCR PDF ze skanów (język polski).
- `dokument_rozpoznaj_obraz` — OCR obrazu (PNG/JPG/TIFF).
- `dokument_rozpoznaj_rodzaj` — rozpoznanie rodzaju dokumentu na podstawie treści.
- `dokument_analiza_pdf` — analiza PDF: strony, wielkość, pokrycie warstwą tekstową, rodzaj.
- `dokument_tabele_pdf` — wykaz tabel z warstwy tekstowej PDF.
- `dokument_roznica` — różnica między dwoma dokumentami (linia po linii).
- `dokument_podzial_wplywu` — podział pliku łączonego wpływu na osobne pozycje.
- `dokument_suma_kontrolna` — SHA-256 pliku (integralność).
- `dokument_docx_na_pdf` — skład DOCX→PDF (LibreOffice/docx2pdf; degradacja do DOCX).
- `dokument_zdolnosci` — stan składników obsługi dokumentów.

### C.6. `zloz_` — skład artefaktów i pism (10)
- `zloz_odpis_mapy_sprawy` — odpis Mapy Sprawy (szablon firmowy, docelowo PDF).
- `zloz_odpis_karty_sprawy` — odpis Karty Sprawy (szablon firmowy, docelowo PDF).
- `zloz_analize_prawna` — Analiza Prawna (szablon firmowy, docelowo PDF).
- `zloz_memorandum_sprawy` — Memorandum Sprawy / przygotowanie do rozprawy (docelowo PDF).
- `zloz_opracowania_sprawy` — pakiet czterech opracowań (odpis Karty, odpis Mapy, Analiza, Memorandum).
- `zloz_konspekt` — konspekt pisma (postać robocza do zatwierdzenia przez Operatora).
- `zloz_opracowanie` — opracowanie ogólne z bloków treści (szablon firmowy).
- `zloz_zarzadzenie` — zarządzenie Prowadzącego sprawę (szablon firmowy).
- `zloz_pismo_procesowe` — finalne pismo procesowe (edytowalny DOCX, wzorzec A–I).
- `zloz_pismo_procesowe_pdf` — pismo procesowe z egzemplarzem PDF (na żądanie).

### C.7. `koszty_` — koszty, opłaty, właściwość (10)
- `koszty_oplata_cywilna` — opłata sądowa cywilna (u.k.s.c.).
- `koszty_wartosc_przedmiotu` — WPS/wartość zaskarżenia (art. 19–26 k.p.c.).
- `koszty_wlasciwosc_rzeczowa` — sąd rejonowy/okręgowy (art. 16–17 k.p.c.).
- `koszty_wlasciwosc_miejscowa` — właściwość ogólna i przemienna (art. 27–37¹ k.p.c.).
- `koszty_dopuszczalnosc_srodka` — dopuszczalność środka zaskarżenia (termin, wymogi, opłata).
- `koszty_zwolnienie` — zwolnienie od kosztów sądowych (art. 102 u.k.s.c.).
- `koszty_odsetki` — odsetki ustawowe/kapitałowe (tabela stopy NBP).
- `koszty_grzywna_karna` — grzywna karna, stawki dzienne (art. 33 k.k.).
- `koszty_oplata_egzekucyjna` — opłata egzekucyjna komornika.
- `koszty_wpis_sadowoadministracyjny` — wpis w postępowaniu sądowoadministracyjnym.

### C.8. `terminy_` — terminy procesowe (4)
- `terminy_rachunek` — rachunek terminu reakcji (data końcowa, przesunięcia, klauzula pilności).
- `terminy_rachunek_rozszerzony` — łańcuch zdarzeń terminowych z datami każdego ogniwa.
- `terminy_przedawnienie` — przedawnienie roszczenia (art. 118, 442¹ k.c. i terminy szczególne).
- `terminy_sposoby_doreczenia` — katalog sposobów doręczenia z chwilą skutku i podstawą.

### C.9. `graf_` — graf sprawy (6)
- `graf_dodaj_podgraf` — dodanie węzłów (norma/przesłanka/fakt/dowód/skutek) i krawędzi.
- `graf_waliduj` — walidacja grafu (krawędzie, drogi norma→skutek, fakty bez dowodu).
- `graf_najsilniejsza_linia` — najsilniejsza droga norma→skutek.
- `graf_najslabszy_skladnik` — najsłabsze składniki (fakty bez dowodu, przesłanki bez faktu).
- `graf_sprzecznosci` — krawędzie sprzeczności z węzłami.
- `graf_normy_przecinajace` — normy o wspólnych faktach (zbieg podstaw).

### C.10. `korelacje_` — analiza korelacji (1)
- `korelacje_niewiarygodnosc` — hipotezy niewiarygodności ze sprzeczności i korelacji Mapy.

### C.11. `sprawy_` — sprawy powiązane (1)
- `sprawy_powiazane` — wyszukanie w Repertorium spraw tej samej strony lub o zbliżonej sygnaturze.

### C.12. `kontrola_` — kontrola obligatoryjna (1)
- `kontrola_uruchom` — przeprowadzenie kontroli obligatoryjnej sprawy (nazwa z katalogu; „Ocena zbiorcza" wykonuje komplet). Zastępuje dawne `run_audit`.

**Razem: 69 narzędzi** (1 + 12 + 7 + 5 + 11 + 10 + 10 + 4 + 6 + 1 + 1 + 1).

---

## D. Kanały i katalogi środowiska (grounding pomocniczy)

- Skrzynka zleceń Operatora (Hub): `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/zlecenia/` (`DANACO_HUB_ZLECENIA` / `DANACO_MCP_INBOX`) — zlecenia JSON, stan świeży = `NOWE`.
- Skrzynka wyników (Hub): `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/wyniki/` (`DANACO_HUB_WYNIKI` / `DANACO_MCP_OUTBOX`) — odpowiedzi JSON; magazyn spraw Hub odświeża się z tej skrzynki. Obsługę realizuje Skill `most-hub`. Zastępuje dawne `hub_outbox_zapisz`.
- Szablony aplikacji Hub: `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja/szablony/*.md`.
- Warstwa instrukcji: `/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/instrukcja-*.txt`.
- Styl redakcyjny: instrukcja językowa Danaco (`instrukcja-jezykowa.txt`) — Danaco Legal Style Supreme (przejmuje rolę dawnego pliku stylu `danaco_styl/...`).

---

## E. Mechanizm wzorca i sumy kontrolnej instrukcji (pkt 8) — DO DOMKNIĘCIA PRZEZ OPERATORA

Katalog `/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/wzorce/` jest przygotowany jako miejsce na wzorcowy egzemplarz instrukcji, do którego odwołuje się klauzula integralności (rozdz. 0 pkt 8 instrukcji systemowej). Sumy kontrolnej **nie wpisano** do żadnej instrukcji — zrobi to Operator dla swojej wersji docelowej. Domknięcie:

1. Po zatwierdzeniu docelowej instrukcji systemowej skopiuj ją do wzorca:
   `cp /danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/instrukcja-systemowa.txt /danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/wzorce/instrukcja-systemowa.wzorzec.txt`
2. Policz sumę kontrolną wzorca:
   `sha256sum /danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/wzorce/instrukcja-systemowa.wzorzec.txt`
3. W treści rozdz. 0 pkt 8 wskaż realną ścieżkę wzorca (`konfiguracja/wzorce/instrukcja-systemowa.wzorzec.txt`) oraz zapisz obliczoną sumę SHA-256. Wtedy klauzula integralności ma realny punkt odniesienia.
4. Analogicznie można utrwalić wzorce instrukcji kontraktowej i prawnej.

---

*Danaco Core CRS v1.0 — Inwentarz środowiska Danaco LexAI Pro*
*© 2025–2026 Danaco Holding Group Sp. z o.o. Wszelkie prawa zastrzeżone.*
