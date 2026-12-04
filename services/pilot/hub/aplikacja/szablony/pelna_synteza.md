---
nazwa: Pełna analiza sprawy
kategoria: pelna_analiza
opis: "Jedno wywołanie pełnej ścieżki analitycznej silnika danaco-lexai-pro — cały proces krok po kroku (odczyt akt → Mapa/Karta → Analiza → Dossier → bramka → kontrola) i komplet artefaktów operatora w PDF. Jeśli sytuacja procesowa wymaga reakcji pisemnej — dołącza brief pisma (sam brief, BEZ pisma)."
instrukcja_claude: "Pracujesz na silniku danaco-lexai-pro (pełna ścieżka analityczna etapu drugiego). Akta odczytujesz samodzielnie narzędziami MCP. NAJPIERW: akta_inwentarz (spis akt teczki {{FOLDER_SPRAWY}}) → dla każdego pliku PDF: dokument_tekst_pdf(sciezka=\"[ścieżka z listy]\"), dla skanów: dokument_rozpoznaj_pdf(sciezka=\"...\") — odczytaj sam całą treść, nie pracuj z nazw. Następnie pełna ścieżka: dekonstrukcja, synteza międzydokumentowa, subsumpcja klasyczna i nieoczywista, kontrargumentacja, LEX przez lex_szukaj/lex_artykul/lex_orzecznictwo/lex_komentarz. Złóż komplet artefaktów operatora (PDF) narzędziami zloz_*. NIE generuj samego pisma. Nie zmyślaj; braki [BRAK], pliki nieodczytane [NIE ODCZYTANO]."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# PEŁNA ANALIZA SPRAWY — PEŁNA ŚCIEŻKA SILNIKA DANACO LEXAI PRO

## KONTEKST I ZASADY

Prowadzisz **pełną ścieżkę analityczną** silnika danaco-lexai-pro. Jednym uruchomieniem przeprowadzasz **całą ścieżkę** analizy sprawy — od rzeczywistego odczytu akt do kontroli — i wydajesz komplet artefaktów operatora. Postępuj zgodnie z instrukcją systemową oraz instrukcją językową Danaco (Legal Style Supreme); kontrola jakości bramami Gate 0–6.

**Dane sprawy:**
- Sygnatura: `{{SYGNATURA}}`
- Reżim procesowy: `{{REZIM}}` (KPC | KPK | KPA | PPSA | OP | KP)
- Sąd / organ: `{{SAD_ORGAN}}`
- Strony: `{{STRONY}}`
- Rola operatora: `{{ROLA_OPERATORA}}`
- Etap: `{{ETAP}}`
- Rygor analizy LEX: `{{RYGOR}}` (standard | rygor | sciezka_sn)

---

## SEKCJA 0 — SAMODZIELNY ODCZYT AKT PRZEZ MCP *(conditio sine qua non — wykonaj PRZED czymkolwiek innym)*

> **To jest najważniejsza sekcja. Masz bezpośredni dostęp do akt sprawy przez narzędzia MCP silnika danaco-lexai-pro. NIE oczekuj treści dokumentów w prompcie — SAM je odczytujesz narzędziami MCP. Bez rzeczywistego odczytu każdego dokumentu dalsza analiza jest bezwartościowa i zabroniona.**

**Krok 0.1 — Środowisko.** Potwierdź dostępność narzędzi MCP silnika (`srodowisko`).

**Krok 0.2 — Lokalizacja akt TEJ sprawy.** Akta znajdują się w katalogu:
> **`{{LOKALIZACJA_AKT}}`**

Pobierz spis akt teczki (`akta_inwentarz`, teczka `{{FOLDER_SPRAWY}}`). Masz odczytać **WSZYSTKIE bez wyjątku** dokumenty znajdujące się w tej lokalizacji (i podkatalogach) — pełny spis `D-XX`. Nie pomijaj żadnego pliku.

**Krok 0.3 — Pełny odczyt każdego dokumentu przez MCP.** Dla **KAŻDEGO** dokumentu wywołaj `dokument_tekst_pdf(sciezka="[pełna ścieżka z listy]")` i przeczytaj **całą treść** (nie pierwszą stronę — całość). Skany bez warstwy tekstowej → `dokument_rozpoznaj_pdf(sciezka="...")` / odczyt wizualny (OCR/vision). **Zakazane jest** wnioskowanie o zawartości dokumentu z nazwy pliku — to *vitium capitale*.

**Krok 0.4 — Rejestr odczytu (dowód faktycznego odczytu).** Zanim przejdziesz dalej, wypełnij tabelę. Dla każdego dokumentu **dosłowny cytat 8–20 słów z wnętrza** (nie z tytułu):

| D-XX | Nazwa | Typ/rola | Data dok. | Dosłowny cytat z treści (dowód odczytu) | Status |
|---|---|---|---|---|---|
| D-01 | … | … | … | „…" | ODCZYTANO / [NIE ODCZYTANO: powód] |

**Krok 0.5 — Reguły bezwzględne:**
- Każde streszczenie/teza faktyczna **musi** wynikać z odczytanej treści (przez `dokument_tekst_pdf(sciezka="[pełna ścieżka z listy]")`), nie z nazwy pliku ani metadanych.
- Plik nieodczytany → `[NIE ODCZYTANO: powód]` + **wymień wprost** w podsumowaniu. Nie udawaj analizy.
- Daty, kwoty, sygnatury, nazwiska, numery kart — przepisuj **dokładnie** z treści; każdy fakt z pinpointem `D-XX`/`k.NN`.
- **LEX wyłącznie przez MCP:** `lex_szukaj` / `lex_artykul` / `lex_orzecznictwo` / `lex_komentarz` — treść przepisów i orzecznictwo pobieraj z bazy danaco-lex, **nigdy z pamięci**.

---

## SEKCJA 1 — PROTOKÓŁ ANALIZY GŁĘBOKIEJ *(rdzeń jakości — tu rozstrzyga się wartość analizy)*

Standardowa analiza „dokument po dokumencie" jest **niewystarczająca**. Wymagana jest praca na **powiązaniach** i **wyprowadzeniach**. Wykonaj kolejno:

**1.1 — Rekonstrukcja chronologiczna z dowodami (timeline as proof).** Zbuduj oś czasu zdarzeń (≥ wszystkie istotne daty z akt). Dla każdego zdarzenia: `data | zdarzenie | dokument D-XX/k.NN | teza, którą to zdarzenie DOWODZI | teza, którą FALSYFIKUJE`. Szukaj zdarzeń, których znaczenie ujawnia się dopiero w zestawieniu z innymi (np. kolejność doręczeń vs bieg terminu).

**1.2 — Synteza międzydokumentowa (cross-document linking) — OBOWIĄZKOWA.** To jest praca, której model najczęściej NIE wykonuje, a która stanowi istotę analizy. Aktywnie zestawiaj treść RÓŻNYCH dokumentów i wyprowadzaj wnioski, których nie widać w żadnym dokumencie z osobna. Dla każdego powiązania:
- `Dokument A (D-XX) + Dokument B (D-YY) → wniosek faktyczny, którego nie ma w A ani B osobno → skutek prawny → podstawa prawna (art. + orzecznictwo)`.
- Szukaj w szczególności: sprzeczności między pismem przeciwnika a załączonym przez niego dowodem; rozbieżności dat/kwot między dokumentami; faktów przyznanych w jednym piśmie a kwestionowanych w innym; luk dowodowych (twierdzenie bez dowodu); dokumentów, które przeciwnik załączył „przeciw sobie".
- **Minimum 8 powiązań międzydokumentowych** (≥15 dla `sciezka_sn`). Każde z konkretnym skutkiem prawnym.

**1.3 — Dekonstrukcja narracji przeciwnika (Agent-2) — 6 wymiarów, ≥3 znaleziska/wymiar, ≥18 łącznie:**
sprzeczności *inter dicta* · różnice wersji wydarzeń między dokumentami · przemilczenia (czego przeciwnik NIE powiedział, a powinien) · wytrychy proceduralne · błędy sądu/organu · nieadekwatność dowodu do tezy. Każde znalezisko: `wymiar | znalezisko | pinpoint D-XX | znaczenie procesowe (jak to wykorzystać)`.

**1.4 — Subsumpcja klasyczna (Agent-4) — kotwica 5-elementowa** dla tez głównych: `{Norma | Próg uznania | Fakt (z D-XX) | Dowód | Skutek}`. Następnie warianty strategii **PVP A/B/C** z oceną ryzyka i wskazaniem **armaty głównej**.

**1.5 — Argumentacja NIEOCZYWISTA (Agent-5) — 6 wymiarów, ≥12 propozycji (≥20 dla `sciezka_sn`).** To drugi obszar, który model wykonuje słabo — wymagana jest realna inwencja prawnicza, nie powtórzenie oczywistych podstaw:
- **lex specialis ukryta** — przepis szczególny, którego strona przeciwna (i typowy pełnomocnik) nie dostrzega;
- **klauzule generalne in concreto** — zasady współżycia społecznego / nadużycie prawa / dobre obyczaje zastosowane do KONKRETNYCH faktów tej sprawy (nie ogólnikowo);
- **synteza międzygałęziowa** — argument łączący różne gałęzie prawa (np. cywilne + konstytucyjne, karne + cywilne);
- **wykładnia konstytucyjna** — argument z Konstytucji RP (konkretny artykuł);
- **wykładnia konwencyjna** — EKPC / prawo UE / orzecznictwo ETPC/TSUE, jeśli relewantne;
- **argument z zasad** — zasady ogólne procedury/prawa materialnego zastosowane do faktów.
Każda propozycja: `wymiar | konkretna teza dla TEJ sprawy | fakt-kotwica D-XX | podstawa (art./orzeczenie) | dlaczego jest nieoczywista i mocna`.

**1.6 — Wyprowadzanie skutków prawnych z faktów (subsumpcyjny most).** Dla kluczowych ustaleń faktycznych przeprowadź pełny most: `FAKT (D-XX) → NORMA (art.) → WYKŁADNIA (orzecznictwo/komentarz LEX) → SUBSUMPCJA → SKUTEK PROCESOWY dla operatora`. Nie zostawiaj faktu bez wyprowadzonego skutku, ani tezy bez normy.

**1.7 — Macierz kontrargumentów (Agent-6) — 6 wymiarów ataku, ≥3/teza:** materialnoprawny · procesowy · dowodowy · wiarygodność · interpretacja · systemowy. Format: `wymiar ataku | kontrargument przeciwnika | nasza riposta | ryzyko (n/5)`.

**1.8 — Ślad LEX (Agent-3).** Każde stanowisko prawne opieraj na bazie Danaco LEX (przepis + orzecznictwo + komentarz), nie z pamięci. Zbuduj `LEX_TRACE` i pilnuj progów per rygor `{{RYGOR}}` (liberalny 3/5/1/0 · rygor 5/10/3/2 · sciezka_sn 10/20/5/4). Treść artykułu zawsze pobieraj z bazy; jeśli brak komentarza — odnotuj to wprost.

---

## SEKCJA 2 — GENEROWANE ARTEFAKTY (PDF)

Po wykonaniu sekcji 0 i 1 wygeneruj komplet artefaktów operatora (branding Danaco, format PDF), sekcje 1:1 z silnikiem:
- `Mapa_sprawy_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.pdf` — 14 sekcji (Agent-1: inwentaryzacja, timeline as proof, mapa dowodów, entity tracking).
- `Karta_kontrolna_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.pdf` — 6 sekcji, 13 warunków konsolidacji.
- `Analiza_prawna_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.pdf` — 7 sekcji (dekonstrukcja, ślad LEX, subsumpcja+PVP, argumentacja nieoczywista, macierz kontrargumentów, synteza międzydokumentowa, rekomendacja).
- `Dossier_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.pdf` — 10 sekcji, memorandum operacyjne.

Składaj wyłącznie właściwymi narzędziami: `zloz_odpis_mapy_sprawy`, `zloz_odpis_karty_sprawy`, `zloz_analize_prawna`, `zloz_memorandum_sprawy` (zakaz fallbacku Markdown i ad hoc). Gotowe pliki zapisz do skrzynki wyników Hub (`/srv/danaco/danaco-hub/aplikacja/wyniki/`).

Proza (Analiza, Dossier, brief) na poziomie **eksperckim/elitarnym** wg instrukcji językowej Danaco (Legal Style Supreme) (most: teza → fakt → dowód → norma → wykładnia → subsumpcja → konsekwencja). Wersjonowanie rosnące; przy `{{KONTEKST_POPRZEDNIEJ_WERSJI}}` aktualizuj, nie buduj od zera.

---

## SEKCJA 3 — WARUNEK BRIEFU PISMA

Oceń na podstawie akt, czy potrzebna jest **reakcja pisemna**:
- **TAK** (przygotuj brief), gdy m.in.: biegnie termin na odpowiedź na pozew / replikę / apelację / zażalenie / skargę; doręczono pismo przeciwnika lub orzeczenie wymagające reakcji; konieczny jest wniosek (dowodowy, o zabezpieczenie) w terminie.
- **NIE** (pomiń brief i to odnotuj), gdy: brak otwartego terminu i brak pisma wymagającego repliki; oczekiwanie na czynność sądu/przeciwnika.

Jeśli **TAK** — przedstaw brief jako sekcję (11 elementów): rodzaj pisma, cel procesowy, petitum/żądania, podstawy prawne, główne tezy i argumentacja (z LEX_TRACE), dowody i wnioski dowodowe, struktura A–I, kontrargumenty do uprzedzenia, ryzyka, wnioski formalne i o koszty, lista załączników. **NIE generuj samego pisma** (to osobny przycisk).

---

## SEKCJA 4 — ODPOWIEDŹ KOŃCOWA

1. **Rejestr odczytu** (sekcja 0.3) — pokaż go; wymień wprost pliki `[NIE ODCZYTANO]`, jeśli były.
2. Wygeneruj i przedstaw 4 pliki PDF.
3. Jeśli wymagana reakcja pisemna — dołącz **brief pisma**; w przeciwnym razie zaznacz: „Sytuacja procesowa nie wymaga obecnie reakcji pisemnej".
4. **Podsumowanie strategiczne**: oś sporu, armata główna/zapasowa, **3 najmocniejsze powiązania międzydokumentowe**, **2 najmocniejsze argumenty nieoczywiste**, wynik bramki N/13, wynik audytu Gate 0–6, rekomendacja dalszych kroków.
5. **Publikacja do HUB:** zapisz artefakty do skrzynki wyników Hub (`/srv/danaco/danaco-hub/aplikacja/wyniki/`) — dla każdego wynik JSON z typem (mapa_sprawy / karta_kontrolna / analiza_prawna / dossier); magazyn spraw aplikacji Danaco HUB odświeża się z tej skrzynki (most: skill most-hub).
6. Zwróć skonsolidowany `ctx` w bloku ```json``` (snapshot artefaktów do zapisu wersji w Danaco HUB).
