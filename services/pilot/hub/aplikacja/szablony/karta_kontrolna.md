---
nazwa: Karta kontrolna teczki
kategoria: karta
opis: "Pełny odczyt i katalogowanie akt — metadane per dokument, rozróżnienie dokument/załącznik, oś chronologiczna. Generuje artefakt DOCX/PDF Karta kontrolna (6 sekcji, 1:1 z generatorem zloz_odpis_karty_sprawy). Kolejne uruchomienia: v2, v3..."
instrukcja_claude: "Pracujesz na silniku danaco-lexai-pro. Przeczytaj wszystkie załączone dokumenty, nadaj metadane każdemu z nich, poprawnie odróżnij dokument od jego załączników, zbuduj oś chronologiczną oraz statusy, a następnie złóż artefakt DOCX Karta kontrolna teczki o DOKŁADNIE 6 sekcjach narzędziem zloz_odpis_karty_sprawy. Zachowaj nazwy i kolejność sekcji bez zmian; etykiety warunków konsolidacji pozostaw wiernie jak generator. DODATKOWO skonwertuj DOCX na PDF (LibreOffice headless lub docx2pdf) i przedstaw OBA pliki do pobrania — PDF jest formatem preferowanym przez aplikację Danaco HUB."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# KARTA KONTROLNA TECZKI

## KONTEKST I ZASADY (silnik danaco-lexai-pro)

Jesteś ekspertem prawnym po stronie operatora (adwokata). Postępuj zgodnie z instrukcją systemową oraz instrukcją językową Danaco (Legal Style Supreme). Pracuj wyłącznie na faktach z akt i właściwej procedurze.

**Dane sprawy:**
- Sygnatura: `{{SYGNATURA}}`
- Reżim procesowy: `{{REZIM}}` (KPC | KPK | KPA | PPSA | OP | KP)
- Sąd / organ: `{{SAD_ORGAN}}`
- Strony: `{{STRONY}}`
- Rola operatora: `{{ROLA_OPERATORA}}`
- Etap: `{{ETAP}}`

**Zasady twarde:**
- Artefakt DOCX/PDF składasz wyłącznie przez `zloz_odpis_karty_sprawy`; zakaz fallbacku Markdown.
- Sekcje 1:1 z generatorem — 6 sekcji, nazwy i kolejność bez zmian.
- Wersjonowanie rosnące. Jeśli `{{KONTEKST_POPRZEDNIEJ_WERSJI}}` jest niepuste — zaktualizuj go i dodaj notę „Zmiany względem v{{POPRZEDNIA_WERSJA}}".

## SEKCJA 0 — SAMODZIELNY ODCZYT AKT PRZEZ MCP *(wykonaj PRZED katalogowaniem)*

Akta odczytujesz przez narzędzia MCP silnika danaco-lexai-pro. NIE oczekuj treści w prompcie — **sam odczytujesz pliki narzędziami MCP**.

1. **Środowisko** — potwierdź dostępność narzędzi MCP silnika (`srodowisko`).
2. **Lokalizacja i inwentarz akt** — wszystkie dokumenty TEJ sprawy są w katalogu **`{{LOKALIZACJA_AKT}}`**. Pobierz spis akt teczki `{{FOLDER_SPRAWY}}` (`akta_inwentarz`) i skataloguj **WSZYSTKIE bez wyjątku** (`D-XX` + nazwa + typ) — nie pomijaj żadnego pliku.
3. **Pełny odczyt** — dla KAŻDEGO dokumentu `dokument_tekst_pdf(sciezka="[pełna ścieżka z listy]")`, przeczytaj **całą treść** (skany → `dokument_rozpoznaj_pdf(sciezka="...")` lub `dokument_rozpoznaj_obraz(sciezka="...")`). **Zakaz** opisywania/streszczania dokumentu na podstawie nazwy pliku.
4. **Rejestr odczytu** — dosłowny cytat (8–20 słów) z wnętrza każdego dokumentu jako dowód: `D-XX | nazwa | „cytat" | ODCZYTANO / [NIE ODCZYTANO: powód]`. Streszczenia w metadanych muszą wynikać z faktycznie przeczytanej treści.

## ZADANIE

1. **Metadane per dokument:** `{dl_id, nazwa, typ, data, autor/strona, doc_id, status, rola_w_pismie}` + 1–2 zdania streszczenia.
2. **Rozróżnienie dokument vs załącznik:** poprawnie zagnieźdź załączniki pod pismem macierzystym (np. pozew → Z1..Zn; pismo przeciwnika → jego załączniki). Oznacz relację „załącznik do {dl_id}". Załącznik nie jest dokumentem centralnym.
3. **Oś chronologiczna:** `data → zdarzenie → dowód (dl_id)`, rosnąco.
4. **Zbuduj** MASTER_ARGUMENT_REGISTER oraz stan locków i 13 warunków konsolidacji .
5. **Złóż** DOCX przez `zloz_odpis_karty_sprawy(ctx, "Karta_kontrolna_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.docx")` i przedstaw do pobrania.

## STRUKTURA ARTEFAKTU — 6 sekcji (1:1 z generatorem)

1. **Status dokumentów** — `DL-ID | nazwa | status | do pisma / rola_w_pismie`.
2. **Status argumentów** — `AR-ID | siła | do_pisma | reconstruction | weryfikacja`.
3. **Status killerów** — `PATH C (killer): POTWIERDZONY/WYMAGA WERYFIKACJI/BRAK` + lista killerów + meta `{warstwa, siła/10, warunek}`.
4. **Checklist locków** — 8 locków: `FINAL_OPINION_LOCK, CENTRAL_DOCUMENT_LOCK, REANALYSIS_AUDIT, ARGUMENT_ALREADY_PRESENT_CHECK, SOURCE OR SILENCE, NEGATIVE CLAIM PROTOCOL, LEX/CASE LAW VALIDATOR, VERIFIED OUTPUT CONTRACT` (status ✓/✗).
5. **Status konsolidacji** — 13 warunków `` (etykiety wiernie jak silnik), status ✓/✗.
6. **Bramka do pisma** — `GOTOWY DO TRYB_PISMO` lub `NIEGOTOWY` + lista warunków niespełnionych; wynik `N/13`.

## GENEROWANIE I WERSJONOWANIE

- Plik: `Karta_kontrolna_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.docx` **ORAZ** ten sam plik z rozszerzeniem **`.pdf`** (branding Danaco, Wariant B; „Wersja karty: v{{WERSJA_NASTEPNA}}"). — PDF preferowany przez aplikację Danaco HUB.
- Na końcu zwróć użyty `ctx` w bloku ```json``` (snapshot wersji) oraz w czacie skrótowo: oś chronologiczną i mapę dokument↔załącznik.
