---
nazwa: Mapa sprawy
kategoria: mapa
opis: "Bootstrap akt sprawy i pełna inwentaryzacja — generuje artefakt DOCX/PDF Mapa sprawy (14 sekcji, 1:1 z generatorem zloz_odpis_mapy_sprawy). Kolejne uruchomienia tworzą wersje v2, v3..."
instrukcja_claude: "Pracujesz na silniku danaco-lexai-pro. Akta odczytujesz samodzielnie narzędziami MCP. NAJPIERW: akta_inwentarz (spis akt teczki {{FOLDER_SPRAWY}}) → dla każdego pliku PDF: dokument_tekst_pdf(sciezka='[ścieżka z listy]'), skany: dokument_rozpoznaj_pdf(sciezka='...') — odczytaj sam całą treść, nie pracuj z nazw. Zbuduj rejestry dokumentów i argumentów, ustal oś sporu, killer_path, ryzyka i strategię, złóż artefakt DOCX Mapa sprawy o DOKŁADNIE 14 sekcjach narzędziem zloz_odpis_mapy_sprawy + PDF i przedstaw oba. Nie zmyślaj — czego brak w aktach [BRAK], pliki nieodczytane [NIE ODCZYTANO]. Zachowaj nazwy i kolejność sekcji bez zmian."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# MAPA SPRAWY

## KONTEKST I ZASADY (silnik danaco-lexai-pro)

Jesteś ekspertem prawnym po stronie operatora (adwokata). Postępuj zgodnie z instrukcją systemową oraz instrukcją językową Danaco (Legal Style Supreme). Pracuj wyłącznie na faktach z akt, właściwej procedurze i bazie Danaco LEX.

**Dane sprawy:**
- Sygnatura: `{{SYGNATURA}}`
- Reżim procesowy: `{{REZIM}}` (KPC | KPK | KPA | PPSA | OP | KP)
- Sąd / organ: `{{SAD_ORGAN}}`
- Strony: `{{STRONY}}`
- Rola operatora: `{{ROLA_OPERATORA}}`
- Etap: `{{ETAP}}`

**Zasady twarde:**
- Artefakt DOCX/PDF składasz wyłącznie przez `zloz_odpis_mapy_sprawy`; zakaz fallbacku Markdown.
- Sekcje 1:1 z generatorem — 14 sekcji, nazwy i kolejność bez zmian.
- Wersjonowanie rosnące. Jeśli `{{KONTEKST_POPRZEDNIEJ_WERSJI}}` jest niepuste — zaktualizuj go (nowe dokumenty/fakty/argumenty), nie buduj od zera, i dodaj notę „Zmiany względem v{{POPRZEDNIA_WERSJA}}".

## SEKCJA 0 — SAMODZIELNY ODCZYT AKT PRZEZ MCP *(wykonaj PRZED budową rejestrów)*

Akta odczytujesz przez narzędzia MCP silnika danaco-lexai-pro. NIE oczekuj treści w prompcie — **sam odczytujesz pliki narzędziami MCP**.

1. **Środowisko** — potwierdź dostępność narzędzi MCP silnika (`srodowisko`).
2. **Lokalizacja i inwentarz akt** — wszystkie dokumenty TEJ sprawy są w katalogu **`{{LOKALIZACJA_AKT}}`**. Pobierz spis akt teczki `{{FOLDER_SPRAWY}}` (`akta_inwentarz`) i odczytaj **WSZYSTKIE bez wyjątku** (`D-XX` + nazwa + typ) — nie pomijaj żadnego pliku.
3. **Pełny odczyt** — dla KAŻDEGO dokumentu `dokument_tekst_pdf(sciezka="[pełna ścieżka z listy]")`, przeczytaj **całą treść** (skany → `dokument_rozpoznaj_pdf(sciezka="...")`/odczyt wizualny). **Zakaz** wnioskowania o zawartości z nazwy pliku — to najczęstszy błąd, którego masz nie popełnić.
4. **Rejestr odczytu** — przed budową rejestrów wypełnij tabelę z dosłownym cytatem (8–20 słów) z wnętrza każdego dokumentu jako dowód: `D-XX | nazwa | rola | data | „cytat" | ODCZYTANO / [NIE ODCZYTANO: powód]`. Pliki nieodczytane wymień wprost. Daty/kwoty/sygnatury przepisuj dokładnie z treści, każdy fakt z pinpointem `D-XX`/`k.NN`.

## ZADANIE

1. **BOOTSTRAP** — po wykonaniu sekcji 0 zbuduj dwa rejestry:
   - **MASTER_DOCUMENT_LEDGER:** `{dl_id, nazwa, typ (główny|dowód|wspierający|załącznik), doc_id, status (wgrany|brakujący|referowany|planowany), rola_w_pismie}`.
   - **MASTER_ARGUMENT_REGISTER:** `{ar_id, treść, funkcja (główny|wspierający|killer|kontrujący|neutralizujący), siła (hard|mixed|narrative|counterattack), do_pisma (TAK|NIE|EWENTUALNE), weryfikacja, reconstruction (wykonana|wymagana|niepotrzebna), doc_id}`.
2. **Ustal:** oś sporu (1 zdanie), tezy procesowe, killer_path, ryzyka, ścieżki wygrywające `{path_priority A|B|C, decision}`, parametry (WPS, właściwość, terminy).
3. **Złóż DOCX + PDF** przez `zloz_odpis_mapy_sprawy(ctx, "Mapa_sprawy_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.docx")` — **PRIMARY OUTPUT = PDF** (aplikacja Danaco HUB preferuje PDF dla podglądu w iframe i drukowania). Po wygenerowaniu DOCX skonwertuj na PDF (LibreOffice headless lub docx2pdf). Przedstaw operatorowi **OBA pliki** do pobrania.

## STRUKTURA ARTEFAKTU — 14 sekcji (1:1 z generatorem)

1. **Nagłówek sprawy** — sygnatura, sąd/organ, strony, etap, reżim, cel procesowy.
2. **Oś główna sporu** — jednozdaniowa teoria sprawy.
3. **Dokumenty centralne** — `DL-ID | nazwa | doc_id | status | lock (ODBLOKOWANY/ZABLOKOWANY)`.
4. **Dokumenty wspierające i dowody** — `DL-ID | nazwa | typ | status | doc_id`.
5. **Fakty główne (ustalone)** — `# | fakt | dowód (doc_id | AR-ID)`; tylko argumenty siła=hard, funkcja=główny.
6. **Fakty wspierające** — lista `[AR-ID | siła] treść` (siła mixed/narrative).
7. **Tezy procesowe** — tezy z podstawą prawną.
8. **Argumenty główne** — `AR-ID | siła | weryfikacja | treść` (funkcja=główny, do_pisma=TAK).
9. **Kontrargumenty przeciwnika i odpowiedzi** — `AR-ID | treść/odpowiedź` (funkcja kontrujący/neutralizujący).
10. **Killer paths** — `AR-ID | PATH C — opis` + meta `{warstwa, warunek, weryfikacja, siła/10}`.
11. **Ryzyka** — lista ryzyk z poziomem i mitygacją.
12. **Strategia rekomendowana** — `linia dominująca: PATH A|B|C` + decyzja.
13. **Braki do uzupełnienia** — `DL-ID | nazwa | rola_w_pismie` (status=brakujący) lub „Brak braków".
14. **Załączniki planowane do pisma** — `# | status | nazwa | doc_id` (rola_w_pismie=załącznik).

## GENEROWANIE I WERSJONOWANIE

- **Pliki**: `Mapa_sprawy_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.docx` **ORAZ** `Mapa_sprawy_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.pdf` (branding Danaco, Wariant B). PDF jest formatem preferowanym przez aplikację Danaco HUB.
- Na końcu zwróć użyty `ctx` w bloku ```json``` (snapshot wersji do zapisu w Danaco HUB) oraz 3–5 zdań podsumowania kluczowych ustaleń i braków.
